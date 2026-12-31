import { randomBytes, randomInt } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import {
  Prisma,
  type Project as PrismaProjectModel,
  ProjectMemberStatus,
  ProjectStatus as PrismaProjectStatus,
  SubscriptionStatus,
  UserRole,
} from '@prisma/client';
import {
  hashInviteCode,
  normalizeInviteCode,
} from '../../../project-invites/utils/invite-code.util.js';
import { toBillingPlanCode } from '../../../billing/domain/constants/plan-limits.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import type {
  InvitedCrewRole,
  ProjectActaItem,
  ProjectActivityItem,
  ProjectCrewMember,
  ProjectEvidenceItem,
  ProjectInviteMatch,
  ProjectPendingMember,
  ProjectRecord,
  ProjectStatus,
  ProjectTaskFormResponse,
  ProjectTaskItem,
  ProjectTaskStatus,
  ProjectTenantContext,
  ProjectUserRole,
} from '../../domain/entities/project.entity.js';
import { InviteEmailAlreadyRegisteredError } from '../../domain/errors/project-domain.errors.js';
import type {
  CreateProjectPersistenceInput,
  CreateProjectTaskPersistenceInput,
  ListProjectsFilters,
  ProjectsRepositoryPort,
  RegisteredInvitedMember,
  RegisterInvitedMemberInput,
  SubmitTaskFormResponsePersistenceInput,
  TaskWithProjectContext,
  TenantProjectUsageStats,
  UpdateProjectPersistenceInput,
  UploadEvidencePersistenceInput,
} from '../../domain/ports/projects.repository.port.js';

type PrismaProjectMemberWithUser = {
  userId: string;
  status: ProjectMemberStatus;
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

type PrismaProjectWithMembers = PrismaProjectModel & {
  members?: readonly PrismaProjectMemberWithUser[];
};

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
} satisfies Prisma.ProjectInclude;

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

  constructor(private readonly prisma: PrismaService) {}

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

    const [[tenantContext], rows] = await Promise.all([
      this.loadTenantData(tenantId),
      this.prisma.project.findMany({
        where,
        include: PROJECT_MEMBERS_INCLUDE,
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    return rows.map((row) => this.toRecord(row, tenantContext));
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

    return {
      projects: projects.length,
      evidencesThisMonth,
    };
  }

  async findByIdInTenant(
    projectId: string,
    tenantId: string,
  ): Promise<ProjectRecord | null> {
    const [[tenantContext], found] = await Promise.all([
      this.loadTenantData(tenantId),
      this.prisma.project.findFirst({
        where: {
          tenantId,
          OR: [{ id: projectId }, { code: projectId }],
        },
        include: PROJECT_MEMBERS_INCLUDE,
      }),
    ]);

    return found ? this.toRecord(found, tenantContext) : null;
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
    const [tenantContext] = await this.loadTenantData(input.tenantId);

    const code = generateProjectCode();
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

    return this.toRecord(created, tenantContext);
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

    const [tenantContext] = await this.loadTenantData(tenantId);
    return this.toRecord(updated, tenantContext);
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
    const [existing, [, crewMembers]] = await Promise.all([
      this.prisma.project.findFirst({
        where: {
          tenantId,
          OR: [{ id: projectId }, { code: projectId }],
        },
        select: { id: true },
      }),
      this.loadTenantData(tenantId),
    ]);
    if (!existing) {
      return null;
    }

    const artifacts = this.ensureArtifacts(existing.id);
    const now = new Date().toISOString();
    const assignee = input.assignedToUserId
      ? crewMembers.find((member) => member.userId === input.assignedToUserId)
      : undefined;

    const newTask: ProjectTaskItem = {
      id: `tsk-${randomBytes(4).toString('hex')}`,
      projectId: existing.id,
      title: input.title,
      description: input.description,
      status: 'PENDING',
      assignedToUserId: assignee?.userId ?? input.assignedToUserId,
      assignedToName: assignee?.fullName ?? null,
      formResponses: [],
      updatedAt: now,
    };

    if (assignee) {
      await this.prisma.projectMember.upsert({
        where: {
          projectId_userId: {
            projectId: existing.id,
            userId: assignee.userId,
          },
        },
        create: {
          projectId: existing.id,
          userId: assignee.userId,
        },
        update: {},
      });
    }

    artifacts.tasks.unshift(newTask);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName: input.actorName,
      summary: `Asignó la tarea "${newTask.title}".`,
      occurredAt: now,
    });

    return newTask;
  }

  async updateTaskStatusInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    status: ProjectTaskStatus,
    actorName: string,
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

    const artifacts = this.ensureArtifacts(existing.id);
    const index = artifacts.tasks.findIndex((item) => item.id === taskId);
    if (index === -1) {
      return null;
    }

    const now = new Date().toISOString();
    const updatedTask: ProjectTaskItem = {
      ...artifacts.tasks[index],
      status,
      updatedAt: now,
    };
    artifacts.tasks[index] = updatedTask;
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName,
      summary: `Cambió el estado de "${updatedTask.title}" a ${status}.`,
      occurredAt: now,
    });

    return updatedTask;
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
    for (const [projectId, artifacts] of this.artifactsByProjectId.entries()) {
      const task = artifacts.tasks.find((item) => item.id === taskId);
      if (task) {
        const project = await this.findByIdInTenant(projectId, tenantId);
        if (!project) {
          return null;
        }
        return { project, task };
      }
    }
    return null;
  }

  async existsTaskOutsideTenant(
    taskId: string,
    tenantId: string,
  ): Promise<boolean> {
    for (const [projectId, artifacts] of this.artifactsByProjectId.entries()) {
      if (artifacts.tasks.some((item) => item.id === taskId)) {
        return this.existsOutsideTenant(projectId, tenantId);
      }
    }
    return false;
  }

  async addTaskFormResponseInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    input: SubmitTaskFormResponsePersistenceInput,
  ): Promise<ProjectTaskFormResponse | null> {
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
    const index = artifacts.tasks.findIndex((item) => item.id === taskId);
    if (index === -1) {
      return null;
    }

    const now = new Date().toISOString();
    const response: ProjectTaskFormResponse = {
      id: `frm-${randomBytes(4).toString('hex')}`,
      taskId,
      formName: input.formName,
      answers: { ...input.answers },
      notes: input.notes,
      submittedByUserId: input.submittedByUserId,
      submittedByName: input.submittedByName,
      submittedAt: now,
    };

    const currentTask = artifacts.tasks[index];
    artifacts.tasks[index] = {
      ...currentTask,
      formResponses: [response, ...(currentTask.formResponses ?? [])],
      updatedAt: now,
    };
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName: input.submittedByName,
      summary: `Envió el formulario "${response.formName}" para la tarea "${currentTask.title}".`,
      occurredAt: now,
    });

    return response;
  }

  async deleteTaskInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    actorName: string,
  ): Promise<boolean> {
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

    const artifacts = this.ensureArtifacts(existing.id);
    const index = artifacts.tasks.findIndex((item) => item.id === taskId);
    if (index === -1) {
      return false;
    }

    const [removed] = artifacts.tasks.splice(index, 1);
    artifacts.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName,
      summary: `Eliminó la tarea "${removed.title}".`,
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
      isActive: member.user.isActive,
    }));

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
        address: row.address,
        city: row.city,
        country: row.country,
        latitude: row.latitude,
        longitude: row.longitude,
        referenceNotes: row.referenceNotes,
      },
      assignedMemberIds: approvedMembers.map((member) => member.userId),
      pendingMembers,
      crewMembers,
      tasks: artifacts ? [...artifacts.tasks] : [],
      actas: artifacts ? [...artifacts.actas] : [],
      evidences: artifacts ? [...artifacts.evidences] : [],
      activities: artifacts ? [...artifacts.activities] : [],
      tenantContext,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
