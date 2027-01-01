import { randomBytes, randomInt } from 'node:crypto';
import { BadRequestException, Inject, Injectable, Optional } from '@nestjs/common';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../storage/domain/ports/object-storage.port.js';
import {
  Prisma,
  type Project as PrismaProjectModel,
  type ProjectSettings as PrismaProjectSettingsModel,
  ProjectMemberStatus,
  ProjectStatus as PrismaProjectStatus,
  SubscriptionStatus,
  type Task as PrismaTaskModel,
  type TaskFormField as PrismaTaskFormFieldModel,
  TaskFormFieldType as PrismaTaskFormFieldType,
  TaskPriority as PrismaTaskPriority,
  TaskStatus as PrismaTaskStatus,
  type TaskSubmission as PrismaTaskSubmissionModel,
  type TaskSubmissionFile as PrismaTaskSubmissionFileModel,
  UserRole,
} from '@prisma/client';
import { LocalFileStorageService } from '../../../actas-documents/infrastructure/storage/local-file-storage.service.js';
import {
  hashInviteCode,
  normalizeInviteCode,
} from '../../../project-invites/utils/invite-code.util.js';
import { toBillingPlanCode } from '../../../billing/domain/constants/plan-limits.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  DEFAULT_PROJECT_SETTINGS,
  type InvitedCrewRole,
  type ProjectActaItem,
  type ProjectActivityItem,
  type ProjectCrewMember,
  type ProjectEvidenceItem,
  type ProjectInviteMatch,
  type ProjectMemberLocationRecord,
  type ProjectPendingMember,
  type ProjectRecord,
  type ProjectSettingsConfig,
  type ProjectStatus,
  type ProjectTaskFormResponse,
  type ProjectTaskItem,
  type ProjectTaskStatus,
  type ProjectTenantContext,
  type ProjectUserRole,
  type TaskFormFieldConfig,
  type TaskFormFieldDefinition,
  type TaskFormFieldType,
  type TaskPriority,
  type TaskSubmissionFileItem,
  type TaskSubmissionRecord,
} from '../../domain/entities/project.entity.js';
import {
  DuplicateClientGeneratedIdError,
  InviteEmailAlreadyRegisteredError,
} from '../../domain/errors/project-domain.errors.js';
import type {
  AssignableUserMatch,
  CreateProjectPersistenceInput,
  CreateProjectTaskPersistenceInput,
  CreateTaskSubmissionPersistenceInput,
  ListProjectsFilters,
  ListProjectTasksFilters,
  ProjectsRepositoryPort,
  RegisteredInvitedMember,
  RegisterInvitedMemberInput,
  SubmitTaskFormResponsePersistenceInput,
  TaskWithProjectContext,
  TenantProjectUsageStats,
  UpdateProjectPersistenceInput,
  UpdateProjectTaskPersistenceInput,
  UploadEvidencePersistenceInput,
} from '../../domain/ports/projects.repository.port.js';

type PrismaProjectMemberWithUser = {
  userId: string;
  status: ProjectMemberStatus;
  isActive?: boolean;
  assignedAt: Date;
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    role: UserRole;
    isActive: boolean;
  };
};

type PrismaTaskWithRelations = PrismaTaskModel & {
  assignedTo?: {
    id: string;
    fullName: string;
    role: UserRole;
  } | null;
  formFields?: readonly PrismaTaskFormFieldModel[];
  _count?: {
    submissions: number;
  };
};

type PrismaSubmissionWithFiles = PrismaTaskSubmissionModel & {
  files: readonly PrismaTaskSubmissionFileModel[];
};

type PrismaProjectWithMembers = PrismaProjectModel & {
  members?: readonly PrismaProjectMemberWithUser[];
  tasks?: readonly PrismaTaskWithRelations[];
  settings?: PrismaProjectSettingsModel | null;
};

const TASK_RELATIONS_INCLUDE = {
  assignedTo: {
    select: {
      id: true,
      fullName: true,
      role: true,
    },
  },
  formFields: {
    orderBy: { order: 'asc' as const },
  },
  _count: {
    select: { submissions: true },
  },
} satisfies Prisma.TaskInclude;

const PROJECT_MEMBERS_INCLUDE = {
  members: {
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          isActive: true,
        },
      },
    },
    orderBy: { assignedAt: 'asc' as const },
  },
  tasks: {
    include: TASK_RELATIONS_INCLUDE,
    orderBy: { createdAt: 'desc' as const },
  },
  settings: true,
} satisfies Prisma.ProjectInclude;

function isPrismaUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const record = error as Record<string, unknown>;
  if (record['code'] === 'P2002' || record['code'] === '23505') {
    return true;
  }
  const meta = record['meta'];
  if (typeof meta === 'object' && meta !== null) {
    const adapterError = (meta as Record<string, unknown>)['driverAdapterError'];
    if (typeof adapterError === 'object' && adapterError !== null) {
      const cause = (adapterError as Record<string, unknown>)['cause'];
      if (typeof cause === 'object' && cause !== null) {
        return (cause as Record<string, unknown>)['originalCode'] === '23505';
      }
    }
  }
  return false;
}

function buildSubmissionFileDownloadUrl(
  taskId: string,
  submissionId: string,
  fileId: string,
): string {
  return `/tasks/${encodeURIComponent(taskId)}/submissions/${encodeURIComponent(submissionId)}/files/${encodeURIComponent(fileId)}`;
}

function mapTaskFormField(row: PrismaTaskFormFieldModel): TaskFormFieldDefinition {
  const cfg =
    row.config && typeof row.config === 'object' && !Array.isArray(row.config)
      ? (row.config as TaskFormFieldConfig)
      : null;
  return {
    id: row.id,
    label: row.label,
    description: row.description,
    required: row.required,
    order: row.order,
    type: row.type as TaskFormFieldType,
    config: cfg,
  };
}

function mapTaskRow(row: PrismaTaskWithRelations): ProjectTaskItem {
  return {
    id: row.id,
    projectId: row.projectId,
    clientGeneratedId: row.clientGeneratedId,
    title: row.title,
    description: row.description,
    status: row.status as ProjectTaskStatus,
    priority: row.priority as TaskPriority,
    dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null,
    assignedToUserId: row.assignedToUserId,
    assignedToName: row.assignedTo?.fullName ?? null,
    assignedToRole: (row.assignedTo?.role as ProjectUserRole | undefined) ?? null,
    fields: (row.formFields ?? []).map(mapTaskFormField),
    submissionsCount: row._count?.submissions ?? 0,
    formResponses: [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapSubmissionFileRow(
  taskId: string,
  row: PrismaTaskSubmissionFileModel,
): TaskSubmissionFileItem {
  return {
    id: row.id,
    submissionId: row.submissionId,
    fieldId: row.fieldId,
    fieldType: row.fieldType as TaskFormFieldType,
    originalName: row.originalName,
    storagePath: row.storagePath,
    disk: row.disk,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    originalSizeBytes: row.originalSizeBytes,
    savedBytes: row.savedBytes,
    isCompressed: row.isCompressed,
    compressionEncoding: row.compressionEncoding,
    downloadUrl: buildSubmissionFileDownloadUrl(taskId, row.submissionId, row.id),
    createdAt: row.createdAt.toISOString(),
  };
}

function mapSubmissionRow(row: PrismaSubmissionWithFiles): TaskSubmissionRecord {
  const answers =
    row.answers &&
    typeof row.answers === 'object' &&
    !Array.isArray(row.answers)
      ? (row.answers as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    taskId: row.taskId,
    projectId: row.projectId,
    clientGeneratedId: row.clientGeneratedId,
    answers,
    notes: row.notes,
    submittedByUserId: row.submittedByUserId,
    submittedByName: row.submittedByName,
    submittedAt: row.submittedAt.toISOString(),
    files: row.files.map((file) => mapSubmissionFileRow(row.taskId, file)),
  };
}

interface RuntimeProjectArtifacts {
  tasks: ProjectTaskItem[];
  actas: ProjectActaItem[];
  evidences: ProjectEvidenceItem[];
  activities: ProjectActivityItem[];
}

function generateRandomPlateCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

function generateProjectCode(): string {
  return `PRJ-${randomBytes(3).toString('hex').toUpperCase()}`;
}

function generateQrInviteCode(shortCode: string): string {
  const clean = shortCode.replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase();
  return `FTQR${clean}${randomBytes(2).toString('hex').toUpperCase()}`;
}

@Injectable()
export class PrismaProjectsRepository implements ProjectsRepositoryPort {
  private readonly artifactsByProjectId = new Map<
    string,
    RuntimeProjectArtifacts
  >();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly localStorage?: LocalFileStorageService,
    @Optional()
    @Inject(OBJECT_STORAGE_PORT)
    private readonly objectStorage?: ObjectStoragePort,
  ) {}

  async listByTenant(
    tenantId: string,
    filters?: ListProjectsFilters,
  ): Promise<readonly ProjectRecord[]> {
    const search = filters?.search?.trim();
    const where: Prisma.ProjectWhereInput = {
      tenantId,
      ...(filters?.status
        ? { status: filters.status as PrismaProjectStatus }
        : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { city: { contains: search, mode: 'insensitive' } },
              { address: { contains: search, mode: 'insensitive' } },
              { code: { contains: search, mode: 'insensitive' } },
              { clientName: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [[tenantContext, tenantUsers], rows] = await Promise.all([
      this.loadTenantData(tenantId),
      this.prisma.project.findMany({
        where,
        include: PROJECT_MEMBERS_INCLUDE,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    return rows.map((row) => this.toRecord(row, tenantContext, tenantUsers));
  }

  async getTenantUsageStats(
    tenantId: string,
  ): Promise<TenantProjectUsageStats> {
    const projects = await this.prisma.project.findMany({
      where: { tenantId },
      select: { id: true },
    });

    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();
    const startOfMonthUtc = new Date(Date.UTC(currentYear, currentMonth, 1));

    let evidencesThisMonth = 0;
    for (const project of projects) {
      const artifacts = this.artifactsByProjectId.get(project.id);
      if (!artifacts) continue;
      for (const evidence of artifacts.evidences) {
        const uploadedDate = new Date(evidence.uploadedAt);
        if (
          !Number.isNaN(uploadedDate.getTime()) &&
          uploadedDate.getUTCFullYear() === currentYear &&
          uploadedDate.getUTCMonth() === currentMonth
        ) {
          evidencesThisMonth += 1;
        }
      }
    }

    const submissionFilesCount =
      typeof this.prisma.taskSubmissionFile?.count === 'function'
        ? await this.prisma.taskSubmissionFile.count({
            where: {
              tenantId,
              createdAt: { gte: startOfMonthUtc },
            },
          })
        : 0;

    return {
      projects: projects.length,
      evidencesThisMonth: evidencesThisMonth + submissionFilesCount,
    };
  }

  async findByIdInTenant(
    projectId: string,
    tenantId: string,
  ): Promise<ProjectRecord | null> {
    const [[tenantContext, tenantUsers], found] = await Promise.all([
      this.loadTenantData(tenantId),
      this.prisma.project.findFirst({
        where: {
          tenantId,
          OR: [{ id: projectId }, { code: projectId }],
        },
        include: PROJECT_MEMBERS_INCLUDE,
      }),
    ]);

    return found ? this.toRecord(found, tenantContext, tenantUsers) : null;
  }

  async existsOutsideTenant(
    projectId: string,
    tenantId: string,
  ): Promise<boolean> {
    const found = await this.prisma.project.findFirst({
      where: {
        tenantId: { not: tenantId },
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    return found !== null;
  }

  async createInTenant(
    input: CreateProjectPersistenceInput,
  ): Promise<ProjectRecord> {
    const [tenantContext, tenantUsers] = await this.loadTenantData(input.tenantId);

    const code = generateProjectCode();
    const initialSettings = input.settings;
    const hasInitialSettings =
      initialSettings !== undefined &&
      typeof this.prisma.projectSettings?.upsert === 'function';

    const created = await this.prisma.project.create({
      data: {
        tenantId: input.tenantId,
        code,
        name: input.name,
        clientName: input.clientName,
        description: input.description,
        status: input.status as PrismaProjectStatus,
        progressPercent: input.progressPercent,
        address: input.location.address,
        city: input.location.city,
        country: input.location.country || 'Colombia',
        latitude: input.location.latitude,
        longitude: input.location.longitude,
        referenceNotes: input.location.referenceNotes,
        qrInviteCode: generateQrInviteCode(code),
        invitePlateCode: generateRandomPlateCode(),
        ...(hasInitialSettings
          ? {
              settings: {
                create: {
                  tenantId: input.tenantId,
                  fileLimitEnabled:
                    initialSettings.fileLimitEnabled ?? false,
                  fileMaxSizeMb: initialSettings.fileMaxSizeMb ?? null,
                  photoLimitEnabled:
                    initialSettings.photoLimitEnabled ?? false,
                  photoMaxSizeMb: initialSettings.photoMaxSizeMb ?? null,
                  projectLocationEnabled:
                    initialSettings.projectLocationEnabled ?? false,
                  projectLatitude: initialSettings.projectLatitude ?? null,
                  projectLongitude: initialSettings.projectLongitude ?? null,
                  projectAddress:
                    initialSettings.projectAddress ?? input.location.address,
                  teamLocationTrackingEnabled:
                    initialSettings.teamLocationTrackingEnabled ?? false,
                },
              },
            }
          : {}),
      },
      include: PROJECT_MEMBERS_INCLUDE,
    });

    const artifacts = this.ensureArtifacts(created.id);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'PROJECT',
      actorName: input.actorName,
      summary: `Proyecto "${created.name}" creado.`,
      occurredAt: created.createdAt.toISOString(),
    });

    return this.toRecord(created, tenantContext, tenantUsers);
  }

  async updateInTenant(
    projectId: string,
    tenantId: string,
    data: UpdateProjectPersistenceInput,
    actorName: string,
  ): Promise<ProjectRecord | null> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
    });
    if (!existing) {
      return null;
    }

    const nextStatus = data.status ?? (existing.status as ProjectStatus);
    const nextProgress =
      data.progressPercent !== undefined
        ? Math.max(0, Math.min(100, Math.round(data.progressPercent)))
        : data.status === 'COMPLETED'
          ? 100
          : undefined;

    if (
      data.settings &&
      typeof this.prisma.projectSettings?.upsert === 'function'
    ) {
      await this.prisma.projectSettings.upsert({
        where: { projectId: existing.id },
        create: {
          tenantId,
          projectId: existing.id,
          fileLimitEnabled: data.settings.fileLimitEnabled ?? false,
          fileMaxSizeMb: data.settings.fileMaxSizeMb ?? null,
          photoLimitEnabled: data.settings.photoLimitEnabled ?? false,
          photoMaxSizeMb: data.settings.photoMaxSizeMb ?? null,
          projectLocationEnabled: data.settings.projectLocationEnabled ?? false,
          projectLatitude: data.settings.projectLatitude ?? null,
          projectLongitude: data.settings.projectLongitude ?? null,
          projectAddress: data.settings.projectAddress ?? existing.address,
          teamLocationTrackingEnabled:
            data.settings.teamLocationTrackingEnabled ?? false,
        },
        update: {
          ...(data.settings.fileLimitEnabled !== undefined
            ? { fileLimitEnabled: data.settings.fileLimitEnabled }
            : {}),
          ...(data.settings.fileMaxSizeMb !== undefined
            ? { fileMaxSizeMb: data.settings.fileMaxSizeMb }
            : {}),
          ...(data.settings.photoLimitEnabled !== undefined
            ? { photoLimitEnabled: data.settings.photoLimitEnabled }
            : {}),
          ...(data.settings.photoMaxSizeMb !== undefined
            ? { photoMaxSizeMb: data.settings.photoMaxSizeMb }
            : {}),
          ...(data.settings.projectLocationEnabled !== undefined
            ? { projectLocationEnabled: data.settings.projectLocationEnabled }
            : {}),
          ...(data.settings.projectLatitude !== undefined
            ? { projectLatitude: data.settings.projectLatitude }
            : {}),
          ...(data.settings.projectLongitude !== undefined
            ? { projectLongitude: data.settings.projectLongitude }
            : {}),
          ...(data.settings.projectAddress !== undefined
            ? { projectAddress: data.settings.projectAddress }
            : {}),
          ...(data.settings.teamLocationTrackingEnabled !== undefined
            ? {
                teamLocationTrackingEnabled:
                  data.settings.teamLocationTrackingEnabled,
              }
            : {}),
        },
      });
    }

    const updated = await this.prisma.project.update({
      where: { id: existing.id },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(data.clientName !== undefined
          ? { clientName: data.clientName.trim() }
          : {}),
        ...(data.description !== undefined
          ? { description: data.description.trim() }
          : {}),
        ...(data.status !== undefined
          ? { status: nextStatus as PrismaProjectStatus }
          : {}),
        ...(nextProgress !== undefined ? { progressPercent: nextProgress } : {}),
        ...(data.address !== undefined ? { address: data.address.trim() } : {}),
        ...(data.city !== undefined ? { city: data.city.trim() } : {}),
        ...(data.country !== undefined ? { country: data.country.trim() } : {}),
        ...(data.latitude !== undefined ? { latitude: data.latitude } : {}),
        ...(data.longitude !== undefined ? { longitude: data.longitude } : {}),
        ...(data.referenceNotes !== undefined
          ? { referenceNotes: data.referenceNotes.trim() }
          : {}),
        ...(data.lastActaCode !== undefined
          ? { lastActaCode: data.lastActaCode }
          : {}),
      },
      include: PROJECT_MEMBERS_INCLUDE,
    });

    const artifacts = this.ensureArtifacts(updated.id);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'PROJECT',
      actorName,
      summary: `Actualizó la configuración del proyecto "${updated.name}".`,
      occurredAt: updated.updatedAt.toISOString(),
    });

    const [tenantContext, tenantUsers] = await this.loadTenantData(tenantId);
    return this.toRecord(updated, tenantContext, tenantUsers);
  }

  async deleteInTenant(projectId: string, tenantId: string): Promise<boolean> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });

    if (!existing) {
      return false;
    }

    const deleted = await this.prisma.project.deleteMany({
      where: {
        id: existing.id,
        tenantId,
      },
    });

    if (deleted.count > 0) {
      this.artifactsByProjectId.delete(existing.id);
      return true;
    }

    return false;
  }

  async createTaskInTenant(
    projectId: string,
    tenantId: string,
    input: CreateProjectTaskPersistenceInput,
  ): Promise<ProjectTaskItem | null> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const fields = input.fields ?? [];

    try {
      const created = await this.prisma.task.create({
        data: {
          tenantId,
          projectId: existing.id,
          clientGeneratedId: input.clientGeneratedId ?? null,
          title: input.title,
          description: input.description,
          status: (input.status ?? 'PENDING') as PrismaTaskStatus,
          priority: (input.priority ?? 'MEDIUM') as PrismaTaskPriority,
          dueDate: input.dueDate ?? null,
          assignedToUserId: input.assignedToUserId,
          createdByUserId: input.createdByUserId ?? null,
          ...(fields.length > 0
            ? {
                formFields: {
                  create: fields.map((field) => ({
                    id: field.id,
                    tenantId,
                    label: field.label,
                    description: field.description,
                    required: field.required,
                    order: field.order,
                    type: field.type as PrismaTaskFormFieldType,
                    config: (field.config ?? undefined) as
                      | Prisma.InputJsonValue
                      | undefined,
                  })),
                },
              }
            : {}),
        },
        include: TASK_RELATIONS_INCLUDE,
      });

      const artifacts = this.ensureArtifacts(existing.id);
      artifacts.activities.unshift({
        id: `act-${randomBytes(4).toString('hex')}`,
        type: 'TASK',
        actorName: input.actorName,
        summary: `Creó la tarea "${created.title}".`,
        occurredAt: created.createdAt.toISOString(),
      });

      return mapTaskRow(created);
    } catch (error) {
      if (isPrismaUniqueViolation(error) && input.clientGeneratedId) {
        throw new DuplicateClientGeneratedIdError(input.clientGeneratedId);
      }
      throw error;
    }
  }

  async listProjectTasksInTenant(
    projectId: string,
    tenantId: string,
    filters?: ListProjectTasksFilters,
  ): Promise<readonly ProjectTaskItem[]> {
    const project = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!project) {
      return [];
    }

    const search = filters?.search?.trim();
    const rows = await this.prisma.task.findMany({
      where: {
        tenantId,
        projectId: project.id,
        ...(filters?.status
          ? { status: filters.status as PrismaTaskStatus }
          : {}),
        ...(filters?.assignedToUserId
          ? { assignedToUserId: filters.assignedToUserId }
          : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: TASK_RELATIONS_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });

    return rows.map(mapTaskRow);
  }

  async updateTaskInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    input: UpdateProjectTaskPersistenceInput,
    actorName: string,
  ): Promise<ProjectTaskItem | null> {
    const existing = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        tenantId,
        project: {
          OR: [{ id: projectId }, { code: projectId }],
        },
      },
      select: { id: true, projectId: true },
    });
    if (!existing) {
      return null;
    }

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (input.fields !== undefined) {
          await tx.taskFormField.deleteMany({
            where: { taskId: existing.id, tenantId },
          });
          if (input.fields.length > 0) {
            await tx.taskFormField.createMany({
              data: input.fields.map((field) => ({
                id: field.id,
                tenantId,
                taskId: existing.id,
                label: field.label,
                description: field.description,
                required: field.required,
                order: field.order,
                type: field.type as PrismaTaskFormFieldType,
                config: (field.config ?? undefined) as
                  | Prisma.InputJsonValue
                  | undefined,
              })),
            });
          }
        }

        return tx.task.update({
          where: { id: existing.id },
          data: {
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.description !== undefined
              ? { description: input.description }
              : {}),
            ...(input.status !== undefined
              ? { status: input.status as PrismaTaskStatus }
              : {}),
            ...(input.priority !== undefined
              ? { priority: input.priority as PrismaTaskPriority }
              : {}),
            ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
            ...(input.assignedToUserId !== undefined
              ? { assignedToUserId: input.assignedToUserId }
              : {}),
            ...(input.clientGeneratedId !== undefined
              ? { clientGeneratedId: input.clientGeneratedId }
              : {}),
          },
          include: TASK_RELATIONS_INCLUDE,
        });
      });

      const artifacts = this.ensureArtifacts(existing.projectId);
      artifacts.activities.unshift({
        id: `act-${randomBytes(4).toString('hex')}`,
        type: 'TASK',
        actorName,
        summary: `Actualizó la tarea "${updated.title}".`,
        occurredAt: updated.updatedAt.toISOString(),
      });

      return mapTaskRow(updated);
    } catch (error) {
      if (isPrismaUniqueViolation(error) && input.clientGeneratedId) {
        throw new DuplicateClientGeneratedIdError(input.clientGeneratedId);
      }
      throw error;
    }
  }

  async findAssignableUserInProject(
    projectId: string,
    tenantId: string,
    userId: string,
  ): Promise<AssignableUserMatch | null> {
    const project = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!project) {
      return null;
    }

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        tenantId,
        isActive: true,
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
      },
    });
    if (!user) {
      return null;
    }

    if (user.role === UserRole.ADMIN) {
      return {
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role as ProjectUserRole,
      };
    }

    const membership = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: project.id,
          userId: user.id,
        },
      },
      select: { status: true, isActive: true },
    });

    if (
      !membership ||
      membership.status !== ProjectMemberStatus.APPROVED ||
      membership.isActive === false
    ) {
      return null;
    }

    return {
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role as ProjectUserRole,
    };
  }

  async checkTenantStorageQuota(
    tenantId: string,
    additionalBytes: number,
  ): Promise<boolean> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { storageUsedBytes: true, storageLimitBytes: true },
    });
    if (!tenant) {
      return false;
    }
    if (tenant.storageLimitBytes <= BigInt(0)) {
      return true;
    }
    return (
      tenant.storageUsedBytes + BigInt(Math.max(0, additionalBytes)) <=
      tenant.storageLimitBytes
    );
  }

  async createTaskSubmissionInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    input: CreateTaskSubmissionPersistenceInput,
  ): Promise<TaskSubmissionRecord | null> {
    const existingTask = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        tenantId,
        project: {
          OR: [{ id: projectId }, { code: projectId }],
        },
      },
      select: { id: true, projectId: true, title: true },
    });
    if (!existingTask) {
      return null;
    }

    const totalBytes = input.files.reduce(
      (sum, file) => sum + Math.max(0, file.sizeBytes),
      0,
    );
    const totalSavedBytes = input.files.reduce(
      (sum, file) => sum + Math.max(0, file.savedBytes ?? 0),
      0,
    );
    const totalOriginalBytes = input.files.reduce(
      (sum, file) => sum + Math.max(0, file.originalSizeBytes ?? file.sizeBytes),
      0,
    );

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const submission = await tx.taskSubmission.create({
          data: {
            tenantId,
            projectId: existingTask.projectId,
            taskId: existingTask.id,
            clientGeneratedId: input.clientGeneratedId ?? null,
            answers: input.answers as Prisma.InputJsonValue,
            notes: input.notes,
            submittedByUserId: input.submittedByUserId,
            submittedByName: input.submittedByName,
            ...(input.files.length > 0
              ? {
                  files: {
                    create: input.files.map((file) => ({
                      tenantId,
                      fieldId: file.fieldId,
                      fieldType: file.fieldType as PrismaTaskFormFieldType,
                      originalName: file.originalName,
                      storagePath: file.storagePath,
                      disk: file.disk,
                      mimeType: file.mimeType,
                      sizeBytes: file.sizeBytes,
                      originalSizeBytes: file.originalSizeBytes ?? file.sizeBytes,
                      savedBytes: file.savedBytes ?? 0,
                      isCompressed: file.isCompressed ?? false,
                      compressionEncoding: file.compressionEncoding ?? null,
                      uploadedById: file.uploadedById,
                    })),
                  },
                }
              : {}),
          },
          include: {
            files: { orderBy: { createdAt: 'asc' } },
          },
        });

        if (totalBytes > 0 || totalSavedBytes > 0 || totalOriginalBytes > 0) {
          await tx.tenant.update({
            where: { id: tenantId },
            data: {
              ...(totalBytes > 0
                ? { storageUsedBytes: { increment: BigInt(totalBytes) } }
                : {}),
              ...(totalSavedBytes > 0
                ? { storageSavedBytes: { increment: BigInt(totalSavedBytes) } }
                : {}),
              ...(totalOriginalBytes > 0
                ? {
                    storageOriginalBytes: {
                      increment: BigInt(totalOriginalBytes),
                    },
                  }
                : {}),
            },
          });
        }

        return submission;
      });

      const artifacts = this.ensureArtifacts(existingTask.projectId);
      artifacts.activities.unshift({
        id: `act-${randomBytes(4).toString('hex')}`,
        type: 'EVIDENCE',
        actorName: input.submittedByName,
        summary: `Envió evidencia para la tarea "${existingTask.title}".`,
        occurredAt: created.submittedAt.toISOString(),
      });

      return mapSubmissionRow(created);
    } catch (error) {
      if (isPrismaUniqueViolation(error) && input.clientGeneratedId) {
        throw new DuplicateClientGeneratedIdError(input.clientGeneratedId);
      }
      throw error;
    }
  }

  async listTaskSubmissionsInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
  ): Promise<readonly TaskSubmissionRecord[]> {
    const rows = await this.prisma.taskSubmission.findMany({
      where: {
        tenantId,
        taskId,
        project: {
          OR: [{ id: projectId }, { code: projectId }],
        },
      },
      include: {
        files: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { submittedAt: 'desc' },
    });

    return rows.map(mapSubmissionRow);
  }

  async findSubmissionFileInTenant(
    taskId: string,
    submissionId: string,
    fileId: string,
    tenantId: string,
  ): Promise<TaskSubmissionFileItem | null> {
    const file = await this.prisma.taskSubmissionFile.findFirst({
      where: {
        id: fileId,
        submissionId,
        tenantId,
        submission: {
          taskId,
          tenantId,
        },
      },
    });
    if (!file) {
      return null;
    }
    return mapSubmissionFileRow(taskId, file);
  }

  async updateTaskStatusInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    status: ProjectTaskStatus,
    actorName: string,
  ): Promise<ProjectTaskItem | null> {
    const existing = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        tenantId,
        project: {
          OR: [{ id: projectId }, { code: projectId }],
        },
      },
      select: { id: true, projectId: true },
    });
    if (!existing) {
      return null;
    }

    const updated = await this.prisma.task.update({
      where: { id: existing.id },
      data: { status: status as PrismaTaskStatus },
      include: TASK_RELATIONS_INCLUDE,
    });

    const artifacts = this.ensureArtifacts(existing.projectId);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName,
      summary: `Cambió el estado de "${updated.title}" a ${status}.`,
      occurredAt: updated.updatedAt.toISOString(),
    });

    return mapTaskRow(updated);
  }

  async addEvidenceInTenant(
    projectId: string,
    tenantId: string,
    input: UploadEvidencePersistenceInput,
  ): Promise<ProjectEvidenceItem | null> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const artifacts = this.ensureArtifacts(existing.id);
    const now = new Date().toISOString();
    const evidence: ProjectEvidenceItem = {
      id: `evd-${randomBytes(4).toString('hex')}`,
      title: input.title,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      uploadedByName: input.uploadedByName,
      uploadedAt: now,
      taskId: input.taskId,
    };

    artifacts.evidences.unshift(evidence);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'EVIDENCE',
      actorName: input.uploadedByName,
      summary: `Subió evidencia "${evidence.title}" (${evidence.fileName}).`,
      occurredAt: now,
    });

    return evidence;
  }

  async rotateQrInviteCodeInTenant(
    projectId: string,
    tenantId: string,
    actorName: string,
  ): Promise<string | null> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true, code: true },
    });
    if (!existing) {
      return null;
    }

    const nextCode = generateQrInviteCode(existing.code);
    const updated = await this.prisma.project.update({
      where: { id: existing.id },
      data: {
        qrInviteCode: nextCode,
        invitePlateCode: generateRandomPlateCode(),
      },
      select: { id: true, qrInviteCode: true, updatedAt: true },
    });

    const artifacts = this.ensureArtifacts(updated.id);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'CREW',
      actorName,
      summary: 'Regeneró el código QR de acceso para cuadrillas.',
      occurredAt: updated.updatedAt.toISOString(),
    });

    return updated.qrInviteCode;
  }

  async findTaskByIdInTenant(
    taskId: string,
    tenantId: string,
  ): Promise<TaskWithProjectContext | null> {
    const foundTask = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        tenantId,
      },
      include: TASK_RELATIONS_INCLUDE,
    });
    if (!foundTask) {
      return null;
    }
    const project = await this.findByIdInTenant(foundTask.projectId, tenantId);
    if (!project) {
      return null;
    }
    return { project, task: mapTaskRow(foundTask) };
  }

  async existsTaskOutsideTenant(
    taskId: string,
    tenantId: string,
  ): Promise<boolean> {
    const found = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        tenantId: { not: tenantId },
      },
      select: { id: true },
    });
    return found !== null;
  }

  async addTaskFormResponseInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    input: SubmitTaskFormResponsePersistenceInput,
  ): Promise<ProjectTaskFormResponse | null> {
    const existingTask = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        tenantId,
        project: {
          OR: [{ id: projectId }, { code: projectId }],
        },
      },
      select: { id: true, projectId: true, title: true },
    });
    if (!existingTask) {
      return null;
    }

    const created = await this.prisma.taskSubmission.create({
      data: {
        tenantId,
        projectId: existingTask.projectId,
        taskId: existingTask.id,
        answers: { ...input.answers, __formName: input.formName },
        notes: input.notes,
        submittedByUserId: input.submittedByUserId,
        submittedByName: input.submittedByName,
      },
    });

    const response: ProjectTaskFormResponse = {
      id: created.id,
      taskId: existingTask.id,
      formName: input.formName,
      answers: { ...input.answers },
      notes: created.notes,
      submittedByUserId: input.submittedByUserId,
      submittedByName: created.submittedByName,
      submittedAt: created.submittedAt.toISOString(),
    };

    const artifacts = this.ensureArtifacts(existingTask.projectId);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName: input.submittedByName,
      summary: `Envió el formulario "${response.formName}" para la tarea "${existingTask.title}".`,
      occurredAt: response.submittedAt,
    });

    return response;
  }

  async deleteTaskInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    actorName: string,
  ): Promise<boolean> {
    const existingTask = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        tenantId,
        project: {
          OR: [{ id: projectId }, { code: projectId }],
        },
      },
      select: { id: true, projectId: true, title: true },
    });
    if (!existingTask) {
      return false;
    }

    const filesToDelete = await this.prisma.taskSubmissionFile.findMany({
      where: {
        tenantId,
        submission: {
          taskId: existingTask.id,
          tenantId,
        },
      },
      select: {
        disk: true,
        storagePath: true,
        sizeBytes: true,
      },
    });

    const reclaimedBytes = filesToDelete.reduce(
      (sum, file) =>
        file.disk !== 'metadata'
          ? sum + BigInt(Math.max(0, file.sizeBytes))
          : sum,
      BigInt(0),
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.task.delete({
        where: { id: existingTask.id },
      });

      if (reclaimedBytes > BigInt(0)) {
        const tenant = await tx.tenant.findUnique({
          where: { id: tenantId },
          select: { storageUsedBytes: true },
        });
        if (tenant) {
          const nextUsed =
            tenant.storageUsedBytes > reclaimedBytes
              ? tenant.storageUsedBytes - reclaimedBytes
              : BigInt(0);
          await tx.tenant.update({
            where: { id: tenantId },
            data: { storageUsedBytes: nextUsed },
          });
        }
      }
    });

    if (filesToDelete.length > 0) {
      await Promise.allSettled(
        filesToDelete.map((file) =>
          this.objectStorage
            ? this.objectStorage.deleteObject(file.storagePath, file.disk)
            : file.disk === 'local'
              ? this.localStorage?.deleteFile(file.storagePath)
              : Promise.resolve(),
        ),
      );
    }

    const artifacts = this.ensureArtifacts(existingTask.projectId);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName,
      summary: `Eliminó la tarea "${existingTask.title}".`,
      occurredAt: new Date().toISOString(),
    });

    return true;
  }

  async findInviteByCode(rawCode: string): Promise<ProjectInviteMatch | null> {
    const normalized = rawCode.trim().toUpperCase();
    const compact = normalizeInviteCode(rawCode);
    const digitsOnly = normalized.replace(/[^0-9]/g, '');

    if (!compact) {
      return null;
    }

    // Backwards compatibility for legacy hyphenated codes saved as FT-QR-XXXXXX-XXXX
    const legacyMatch = /^FTQR([A-Z0-9]{6})([A-Z0-9]{4})$/.exec(compact);
    const legacyHyphenated = legacyMatch
      ? `FT-QR-${legacyMatch[1]}-${legacyMatch[2]}`
      : null;

    let found = await this.prisma.project.findFirst({
      where: {
        OR: [
          { qrInviteCode: { equals: compact, mode: 'insensitive' } },
          { qrInviteCode: { equals: normalized, mode: 'insensitive' } },
          ...(legacyHyphenated
            ? [{ qrInviteCode: { equals: legacyHyphenated, mode: 'insensitive' as const } }]
            : []),
          ...(digitsOnly.length === 6
            ? [{ invitePlateCode: digitsOnly }]
            : []),
        ],
      },
      include: {
        tenant: {
          include: {
            subscription: true,
          },
        },
      },
    });

    let inviteId: string | undefined;
    let assignedRole: InvitedCrewRole | undefined;

    if (!found) {
      const inviteRow = await this.prisma.projectInvite.findUnique({
        where: { codeHash: hashInviteCode(compact) },
        select: {
          id: true,
          roleAssigned: true,
          revokedAt: true,
          expiresAt: true,
          usesCount: true,
          maxUses: true,
          project: {
            include: {
              tenant: {
                include: {
                  subscription: true,
                },
              },
            },
          },
        },
      });
      if (
        inviteRow &&
        inviteRow.revokedAt === null &&
        inviteRow.expiresAt.getTime() > Date.now() &&
        inviteRow.usesCount < inviteRow.maxUses
      ) {
        found = inviteRow.project;
        inviteId = inviteRow.id;
        assignedRole =
          inviteRow.roleAssigned === UserRole.SUPERVISOR
            ? 'SUPERVISOR'
            : 'TECH';
      }
    }

    if (!found) {
      return null;
    }

    return {
      projectId: found.id,
      projectCode: found.code,
      projectName: found.name,
      tenantId: found.tenantId,
      companyName: found.tenant.name,
      tenantActive:
        found.tenant.subscription?.status === SubscriptionStatus.ACTIVE,
      qrInviteCode: normalizeInviteCode(found.qrInviteCode),
      invitePlateCode: found.invitePlateCode,
      ...(inviteId ? { inviteId, assignedRole } : {}),
    };
  }

  async registerInvitedMember(
    input: RegisterInvitedMemberInput,
  ): Promise<RegisteredInvitedMember> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      throw new InviteEmailAlreadyRegisteredError(normalizedEmail);
    }

    const prismaRole =
      input.role === 'SUPERVISOR' ? UserRole.SUPERVISOR : UserRole.TECH;

    try {
      const targetMembershipStatus =
        input.membershipStatus === 'APPROVED'
          ? ProjectMemberStatus.APPROVED
          : ProjectMemberStatus.PENDING;

      const created = await this.prisma.$transaction(async (tx) => {
        if (input.inviteId) {
          const updatedInvite = await tx.projectInvite.updateMany({
            where: {
              id: input.inviteId,
              tenantId: input.tenantId,
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
            data: { usesCount: { increment: 1 } },
          });
          if (updatedInvite.count !== 1) {
            throw new BadRequestException({
              code: 'INVITE_EXHAUSTED',
              message:
                'El código de invitación ya no es válido o alcanzó el límite de usos.',
            });
          }
          const refreshedInvite = await tx.projectInvite.findUnique({
            where: { id: input.inviteId },
            select: { usesCount: true, maxUses: true },
          });
          if (
            refreshedInvite &&
            refreshedInvite.usesCount > refreshedInvite.maxUses
          ) {
            throw new BadRequestException({
              code: 'INVITE_EXHAUSTED',
              message:
                'El código de invitación alcanzó el máximo de usos permitidos.',
            });
          }
        }

        const user = await tx.user.create({
          data: {
            tenantId: input.tenantId,
            fullName: input.fullName.trim(),
            email: normalizedEmail,
            phone: input.phone.trim(),
            passwordHash: input.passwordHash,
            role: prismaRole,
            isActive: true,
          },
          select: {
            id: true,
            tenantId: true,
            email: true,
            fullName: true,
            role: true,
          },
        });

        await tx.projectMember.upsert({
          where: {
            projectId_userId: {
              projectId: input.projectId,
              userId: user.id,
            },
          },
          create: {
            projectId: input.projectId,
            userId: user.id,
            status: targetMembershipStatus,
          },
          update: {
            status: targetMembershipStatus,
          },
        });

        return user;
      });

      const artifacts = this.ensureArtifacts(input.projectId);
      artifacts.activities.unshift({
        id: `act-${randomBytes(4).toString('hex')}`,
        type: 'CREW',
        actorName: created.fullName,
        summary: `Se unió al proyecto como ${created.role} mediante invitación (sin pago).`,
        occurredAt: new Date().toISOString(),
      });

      return {
        userId: created.id,
        tenantId: created.tenantId,
        email: created.email,
        fullName: created.fullName,
        role: created.role as InvitedCrewRole,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new InviteEmailAlreadyRegisteredError(normalizedEmail);
      }
      throw error;
    }
  }

  async updateMemberStatusInTenant(
    projectId: string,
    tenantId: string,
    targetUserId: string,
    status: 'APPROVED' | 'REJECTED',
    actorName: string,
  ): Promise<{
    readonly projectId: string;
    readonly userId: string;
    readonly status: 'APPROVED' | 'REJECTED';
    readonly role: ProjectUserRole;
  } | null> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const member = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: existing.id,
          userId: targetUserId,
        },
      },
      include: {
        user: {
          select: { fullName: true, role: true },
        },
      },
    });
    if (!member) {
      return null;
    }

    await this.prisma.projectMember.update({
      where: {
        projectId_userId: {
          projectId: existing.id,
          userId: targetUserId,
        },
      },
      data: {
        status:
          status === 'APPROVED'
            ? ProjectMemberStatus.APPROVED
            : ProjectMemberStatus.REJECTED,
        ...(status === 'APPROVED' ? { isActive: true } : {}),
      },
    });

    const artifacts = this.ensureArtifacts(existing.id);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'CREW',
      actorName,
      summary:
        status === 'APPROVED'
          ? `Aprobó el acceso de ${member.user.fullName} al proyecto.`
          : `Rechazó la solicitud de ${member.user.fullName}.`,
      occurredAt: new Date().toISOString(),
    });

    return {
      projectId: existing.id,
      userId: targetUserId,
      status,
      role: member.user.role as ProjectUserRole,
    };
  }

  async removeMemberInTenant(
    projectId: string,
    tenantId: string,
    targetUserId: string,
    actorName: string,
  ): Promise<'REMOVED' | 'NOT_FOUND' | 'CANNOT_REMOVE_ADMIN'> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!existing) {
      return 'NOT_FOUND';
    }

    const member = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: existing.id,
          userId: targetUserId,
        },
      },
      include: {
        user: {
          select: { fullName: true, role: true },
        },
      },
    });
    if (!member) {
      return 'NOT_FOUND';
    }

    if (member.user.role === UserRole.ADMIN) {
      return 'CANNOT_REMOVE_ADMIN';
    }

    await this.prisma.projectMember.deleteMany({
      where: {
        projectId: existing.id,
        userId: targetUserId,
      },
    });

    const artifacts = this.ensureArtifacts(existing.id);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'CREW',
      actorName,
      summary: `Revocó el acceso de ${member.user.fullName} a este proyecto.`,
      occurredAt: new Date().toISOString(),
    });

    return 'REMOVED';
  }

  async findMemberInTenant(
    projectId: string,
    tenantId: string,
    targetUserId: string,
  ): Promise<{
    readonly projectId: string;
    readonly userId: string;
    readonly fullName: string;
    readonly role: ProjectUserRole;
    readonly status: 'PENDING' | 'APPROVED' | 'REJECTED';
    readonly isActive?: boolean;
  } | null> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const member = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: existing.id,
          userId: targetUserId,
        },
      },
      include: {
        user: {
          select: { fullName: true, role: true },
        },
      },
    });
    if (!member) {
      return null;
    }

    return {
      projectId: existing.id,
      userId: targetUserId,
      fullName: member.user.fullName,
      role: member.user.role as ProjectUserRole,
      status: member.status,
      isActive: member.isActive ?? true,
    };
  }

  async updateMemberActiveInTenant(
    projectId: string,
    tenantId: string,
    targetUserId: string,
    isActive: boolean,
    actorName: string,
  ): Promise<{
    readonly projectId: string;
    readonly userId: string;
    readonly role: ProjectUserRole;
    readonly isActive: boolean;
  } | null> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const member = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: existing.id,
          userId: targetUserId,
        },
      },
      include: {
        user: {
          select: { fullName: true, role: true },
        },
      },
    });
    if (
      !member ||
      member.user.role === UserRole.ADMIN ||
      member.status !== ProjectMemberStatus.APPROVED
    ) {
      return null;
    }

    await this.prisma.projectMember.update({
      where: {
        projectId_userId: {
          projectId: existing.id,
          userId: targetUserId,
        },
      },
      data: { isActive },
    });

    const artifacts = this.ensureArtifacts(existing.id);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'CREW',
      actorName,
      summary: isActive
        ? `Reactivó a ${member.user.fullName} en este proyecto.`
        : `Desactivó a ${member.user.fullName} en este proyecto.`,
      occurredAt: new Date().toISOString(),
    });

    return {
      projectId: existing.id,
      userId: targetUserId,
      role: member.user.role as ProjectUserRole,
      isActive,
    };
  }

  async updateMemberRoleInTenant(
    projectId: string,
    tenantId: string,
    targetUserId: string,
    role: 'TECH' | 'SUPERVISOR',
    actorName: string,
  ): Promise<{
    readonly projectId: string;
    readonly userId: string;
    readonly role: 'TECH' | 'SUPERVISOR';
  } | null> {
    const existing = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const member = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: existing.id,
          userId: targetUserId,
        },
      },
      include: {
        user: {
          select: { fullName: true, role: true },
        },
      },
    });
    if (!member || member.user.role === UserRole.ADMIN) {
      return null;
    }

    const prismaRole =
      role === 'SUPERVISOR' ? UserRole.SUPERVISOR : UserRole.TECH;

    const updated = await this.prisma.user.updateMany({
      where: {
        id: targetUserId,
        tenantId,
      },
      data: { role: prismaRole },
    });
    if (updated.count === 0) {
      return null;
    }

    const artifacts = this.ensureArtifacts(existing.id);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'CREW',
      actorName,
      summary: `Cambió el rol de ${member.user.fullName} a ${role}.`,
      occurredAt: new Date().toISOString(),
    });

    return {
      projectId: existing.id,
      userId: targetUserId,
      role,
    };
  }

  async upsertMemberLocationInTenant(
    projectId: string,
    tenantId: string,
    userId: string,
    input: {
      readonly latitude: number;
      readonly longitude: number;
      readonly accuracy: number | null;
    },
  ): Promise<ProjectMemberLocationRecord | null> {
    const project = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!project) {
      return null;
    }

    const now = new Date();
    const row = await this.prisma.projectMemberLocation.upsert({
      where: {
        projectId_userId: {
          projectId: project.id,
          userId,
        },
      },
      create: {
        tenantId,
        projectId: project.id,
        userId,
        latitude: input.latitude,
        longitude: input.longitude,
        accuracy: input.accuracy,
        recordedAt: now,
      },
      update: {
        latitude: input.latitude,
        longitude: input.longitude,
        accuracy: input.accuracy,
        recordedAt: now,
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
    });

    return {
      userId: row.user.id,
      fullName: row.user.fullName,
      email: row.user.email,
      role: row.user.role as ProjectUserRole,
      latitude: row.latitude,
      longitude: row.longitude,
      accuracy: row.accuracy,
      recordedAt: row.recordedAt.toISOString(),
    };
  }

  async listActiveTeamLocationsInTenant(
    projectId: string,
    tenantId: string,
  ): Promise<readonly ProjectMemberLocationRecord[]> {
    const project = await this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    if (!project) {
      return [];
    }

    const rows = await this.prisma.projectMemberLocation.findMany({
      where: {
        tenantId,
        projectId: project.id,
        user: {
          isActive: true,
          role: { in: [UserRole.TECH, UserRole.SUPERVISOR] },
          projectMemberships: {
            some: {
              projectId: project.id,
              status: ProjectMemberStatus.APPROVED,
              isActive: true,
            },
          },
        },
      },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: true,
          },
        },
      },
      orderBy: { recordedAt: 'desc' },
    });

    return rows.map((row) => ({
      userId: row.user.id,
      fullName: row.user.fullName,
      email: row.user.email,
      role: row.user.role as ProjectUserRole,
      latitude: row.latitude,
      longitude: row.longitude,
      accuracy: row.accuracy,
      recordedAt: row.recordedAt.toISOString(),
    }));
  }

  private ensureArtifacts(projectId: string): RuntimeProjectArtifacts {
    let artifacts = this.artifactsByProjectId.get(projectId);
    if (!artifacts) {
      artifacts = {
        tasks: [],
        actas: [],
        evidences: [],
        activities: [],
      };
      this.artifactsByProjectId.set(projectId, artifacts);
    }
    return artifacts;
  }

  private async loadTenantData(
    tenantId: string,
  ): Promise<[ProjectTenantContext, readonly ProjectCrewMember[]]> {
    const [tenant, users] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        include: { subscription: true },
      }),
      this.prisma.user.findMany({
        where: { tenantId },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          isActive: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const tenantContext: ProjectTenantContext = {
      tenantId,
      companyName: tenant?.name ?? 'Organización FieldTasker',
      planCode: tenant?.subscription?.planCode
        ? toBillingPlanCode(tenant.subscription.planCode)
        : null,
      subscriptionStatus: tenant?.subscription?.status ?? null,
    };

    const crewMembers: ProjectCrewMember[] = users.map((user) => ({
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role as ProjectUserRole,
      isActive: user.isActive,
    }));

    return [tenantContext, crewMembers];
  }

  private toRecord(
    row: PrismaProjectWithMembers,
    tenantContext: ProjectTenantContext,
    allTenantUsers: readonly ProjectCrewMember[] = [],
  ): ProjectRecord {
    const artifacts = this.artifactsByProjectId.get(row.id);
    const rawMembers = row.members ?? [];
    const approvedMembers = rawMembers.filter(
      (member) => member.status === ProjectMemberStatus.APPROVED,
    );
    const pendingMembers: ProjectPendingMember[] = rawMembers
      .filter((member) => member.status === ProjectMemberStatus.PENDING)
      .map((member) => ({
        userId: member.user.id,
        fullName: member.user.fullName,
        email: member.user.email,
        phone: member.user.phone,
        role: member.user.role as ProjectUserRole,
        status: 'PENDING' as const,
        requestedAt: member.assignedAt.toISOString(),
      }));
    const crewMembers: ProjectCrewMember[] = approvedMembers.map((member) => ({
      userId: member.user.id,
      fullName: member.user.fullName,
      email: member.user.email,
      phone: member.user.phone,
      role: member.user.role as ProjectUserRole,
      isActive: (member.isActive ?? true) && member.user.isActive,
    }));

    const assignableMap = new Map<string, ProjectCrewMember>();
    for (const member of crewMembers) {
      if (member.isActive) {
        assignableMap.set(member.userId, member);
      }
    }
    for (const tenantUser of allTenantUsers) {
      if (tenantUser.role === 'ADMIN' && tenantUser.isActive) {
        assignableMap.set(tenantUser.userId, tenantUser);
      }
    }

    const dbTasks = row.tasks ? row.tasks.map(mapTaskRow) : null;
    const mappedSettings: ProjectSettingsConfig = row.settings
      ? {
          fileLimitEnabled: row.settings.fileLimitEnabled,
          fileMaxSizeMb: row.settings.fileMaxSizeMb,
          photoLimitEnabled: row.settings.photoLimitEnabled,
          photoMaxSizeMb: row.settings.photoMaxSizeMb,
          projectLocationEnabled: row.settings.projectLocationEnabled,
          projectLatitude: row.settings.projectLatitude,
          projectLongitude: row.settings.projectLongitude,
          projectAddress: row.settings.projectAddress,
          teamLocationTrackingEnabled: row.settings.teamLocationTrackingEnabled,
        }
      : {
          ...DEFAULT_PROJECT_SETTINGS,
          projectLocationEnabled:
            row.latitude !== null && row.longitude !== null,
          projectLatitude: row.latitude,
          projectLongitude: row.longitude,
          projectAddress: row.address,
        };

    return {
      id: row.id,
      tenantId: row.tenantId,
      code: row.code,
      name: row.name,
      clientName: row.clientName,
      description: row.description,
      status: row.status as ProjectStatus,
      progressPercent: row.progressPercent,
      lastActaCode: row.lastActaCode,
      qrInviteCode: row.qrInviteCode,
      invitePlateCode: row.invitePlateCode,
      location: {
        address: mappedSettings.projectAddress || row.address,
        city: row.city,
        country: row.country,
        latitude: mappedSettings.projectLocationEnabled
          ? (mappedSettings.projectLatitude ?? row.latitude)
          : null,
        longitude: mappedSettings.projectLocationEnabled
          ? (mappedSettings.projectLongitude ?? row.longitude)
          : null,
        referenceNotes: row.referenceNotes,
      },
      assignedMemberIds: approvedMembers
        .filter((member) => (member.isActive ?? true) && member.user.isActive)
        .map((member) => member.userId),
      pendingMembers,
      crewMembers,
      assignableUsers: Array.from(assignableMap.values()),
      tasks: dbTasks ?? (artifacts ? [...artifacts.tasks] : []),
      actas: artifacts ? [...artifacts.actas] : [],
      evidences: artifacts ? [...artifacts.evidences] : [],
      activities: artifacts ? [...artifacts.activities] : [],
      tenantContext,
      settings: mappedSettings,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
