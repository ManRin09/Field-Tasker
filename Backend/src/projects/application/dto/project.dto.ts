import type {
  ProjectActaItem,
  ProjectActivityItem,
  ProjectCrewMember,
  ProjectEvidenceItem,
  ProjectLocationInfo,
  ProjectPendingMember,
  ProjectRecord,
  ProjectSettingsConfig,
  ProjectStatus,
  ProjectTaskItem,
  ProjectTaskStatus,
  ProjectTenantContext,
  ProjectUserRole,
  TaskFormAnswerValue,
  TaskFormFieldDefinition,
  TaskPriority,
} from '../../domain/entities/project.entity.js';
import { DEFAULT_PROJECT_SETTINGS } from '../../domain/entities/project.entity.js';
import type { StoragePolicySettings } from '../../../storage/domain/entities/storage-settings.entity.js';
import type { RawTaskFormFieldInput } from '../../domain/validators/task-form.validator.js';

export interface ProjectSummaryDto {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly description: string;
  readonly status: ProjectStatus;
  readonly progressPercent: number;
  readonly assignedTechniciansCount: number;
  readonly crewInitials: readonly string[];
  readonly signedActasCount: number;
  readonly lastActaCode: string | null;
  readonly evidencesCount: number;
  readonly city: string;
  readonly address: string;
  readonly country: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectPermissionsDto {
  readonly canEditProject: boolean;
  readonly canDeleteProject: boolean;
  readonly canManageSettings: boolean;
  readonly canManageCrewQr: boolean;
  readonly canManageMembers: boolean;
  readonly canManageBilling: boolean;
  readonly canAssignTasks: boolean;
  readonly canEditTasks: boolean;
  readonly canDeleteTask: boolean;
  readonly canRespondToTasks: boolean;
  readonly canUpdateAssignedTaskStatus: boolean;
  readonly canUploadEvidence: boolean;
}

export interface ProjectDetailDto {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly description: string;
  readonly status: ProjectStatus;
  readonly progressPercent: number;
  readonly assignedTechniciansCount: number;
  readonly signedActasCount: number;
  readonly evidencesCount: number;
  readonly qrInviteCode: string | null;
  readonly qrJoinUrl?: string | null;
  readonly qrDataUrl?: string | null;
  readonly invitePlateCode?: string | null;
  readonly location: ProjectLocationInfo;
  readonly crewMembers: readonly ProjectCrewMember[];
  readonly assignableUsers?: readonly ProjectCrewMember[];
  readonly pendingMembers: readonly ProjectPendingMember[];
  readonly tasks: readonly ProjectTaskItem[];
  readonly actas: readonly ProjectActaItem[];
  readonly evidences: readonly ProjectEvidenceItem[];
  readonly activities: readonly ProjectActivityItem[];
  readonly tenantContext: ProjectTenantContext;
  readonly settings?: ProjectSettingsConfig;
  readonly storagePolicy?: StoragePolicySettings;
  readonly permissions: ProjectPermissionsDto;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ListProjectsInputDto {
  readonly search?: string;
  readonly status?: ProjectStatus;
}

export interface CreateProjectInputDto {
  readonly name: string;
  readonly clientName?: string;
  readonly description?: string;
  readonly status?: ProjectStatus;
  readonly progressPercent?: number;
  readonly address?: string;
  readonly city?: string;
  readonly country?: string;
  readonly referenceNotes?: string;
  readonly projectLocationEnabled?: boolean;
  readonly projectLatitude?: number | null;
  readonly projectLongitude?: number | null;
  readonly projectAddress?: string;
}

export interface UpdateProjectInputDto {
  readonly name?: string;
  readonly clientName?: string;
  readonly description?: string;
  readonly status?: ProjectStatus;
  readonly progressPercent?: number;
  readonly address?: string;
  readonly city?: string;
  readonly country?: string;
  readonly referenceNotes?: string;
  readonly lastActaCode?: string | null;
  readonly fileLimitEnabled?: boolean;
  readonly fileMaxSizeMb?: number | null;
  readonly photoLimitEnabled?: boolean;
  readonly photoMaxSizeMb?: number | null;
  readonly projectLocationEnabled?: boolean;
  readonly projectLatitude?: number | null;
  readonly projectLongitude?: number | null;
  readonly projectAddress?: string;
  readonly teamLocationTrackingEnabled?: boolean;
}

export interface ProjectSettingsDto extends ProjectSettingsConfig {
  readonly projectId: string;
  readonly description: string;
}

export interface ProjectMemberLocationDto {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: ProjectUserRole;
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy: number | null;
  readonly recordedAt: string;
}

export interface ReportMemberLocationInputDto {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy?: number | null;
}

export interface CreateProjectTaskInputDto {
  readonly title: string;
  readonly description?: string;
  readonly status?: ProjectTaskStatus;
  readonly priority?: TaskPriority;
  readonly dueDate?: string | null;
  readonly clientGeneratedId?: string | null;
  readonly assignedToUserId?: string | null;
  readonly fields?: readonly RawTaskFormFieldInput[];
}

export interface UpdateProjectTaskInputDto {
  readonly title?: string;
  readonly description?: string;
  readonly status?: ProjectTaskStatus;
  readonly priority?: TaskPriority;
  readonly dueDate?: string | null;
  readonly clientGeneratedId?: string | null;
  readonly assignedToUserId?: string | null;
  readonly fields?: readonly RawTaskFormFieldInput[];
}

export interface ListProjectTasksInputDto {
  readonly status?: ProjectTaskStatus;
  readonly assignedToUserId?: string;
  readonly search?: string;
}

export interface UploadedTaskEvidenceFileInput {
  readonly fieldname: string;
  readonly originalName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly tempFilePath?: string;
  readonly buffer?: Buffer;
}

export interface SubmitTaskEvidenceInputDto {
  readonly answers: Readonly<Record<string, unknown>>;
  readonly notes?: string;
  readonly clientGeneratedId?: string | null;
  readonly files: readonly UploadedTaskEvidenceFileInput[];
}

export interface TaskDetailDto extends ProjectTaskItem {
  readonly projectId: string;
  readonly projectCode: string;
  readonly projectName: string;
  readonly fields: readonly TaskFormFieldDefinition[];
  readonly submissionsCount: number;
  readonly storagePolicy?: StoragePolicySettings;
  readonly projectSettings?: ProjectSettingsConfig;
}

export interface UpdateTaskStatusInputDto {
  readonly status: ProjectTaskStatus;
}

export interface UploadEvidenceInputDto {
  readonly title: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly taskId?: string;
}

export interface SubmitTaskFormResponseInputDto {
  readonly formName?: string;
  readonly answers: Readonly<Record<string, TaskFormAnswerValue>>;
  readonly notes?: string;
}

export interface ProjectTaskSummaryDto extends ProjectTaskItem {
  readonly projectId: string;
  readonly projectCode: string;
  readonly projectName: string;
}

export interface ProjectInvitePreviewDto {
  readonly projectId: string;
  readonly projectCode: string;
  readonly projectName: string;
  readonly companyName: string;
  readonly qrInviteCode: string;
  readonly invitePlateCode: string;
  readonly allowedRoles: readonly ('TECH' | 'SUPERVISOR')[];
  readonly requiresPayment: false;
}

export interface JoinProjectByInviteInputDto {
  readonly inviteCode: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly password: string;
  readonly role?: 'TECH' | 'SUPERVISOR';
}

export interface JoinProjectByInviteResponseDto {
  readonly userId: string;
  readonly tenantId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly companyName: string;
  readonly plate: string;
  readonly email: string;
  readonly role: 'TECH' | 'SUPERVISOR';
  readonly membershipStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  readonly requiresPayment: false;
}

export function resolveRolePermissions(
  role: ProjectUserRole,
): ProjectPermissionsDto {
  switch (role) {
    case 'ADMIN':
      return {
        canEditProject: true,
        canDeleteProject: true,
        canManageSettings: true,
        canManageCrewQr: true,
        canManageMembers: true,
        canManageBilling: true,
        canAssignTasks: true,
        canEditTasks: true,
        canDeleteTask: true,
        canRespondToTasks: true,
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
      };
    case 'SUPERVISOR':
      return {
        canEditProject: false,
        canDeleteProject: false,
        canManageSettings: false,
        canManageCrewQr: false,
        canManageMembers: false,
        canManageBilling: false,
        canAssignTasks: true,
        canEditTasks: true,
        canDeleteTask: true,
        canRespondToTasks: true,
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
      };
    case 'TECH':
      return {
        canEditProject: false,
        canDeleteProject: false,
        canManageSettings: false,
        canManageCrewQr: false,
        canManageMembers: false,
        canManageBilling: false,
        canAssignTasks: false,
        canEditTasks: false,
        canDeleteTask: false,
        canRespondToTasks: true,
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
      };
  }
}

export function computeProgressPercent(
  tasks: readonly ProjectTaskItem[],
): number {
  if (tasks.length === 0) {
    return 0;
  }
  const completedCount = tasks.filter(
    (task) => task.status === 'COMPLETED',
  ).length;
  const inProgressCount = tasks.filter(
    (task) => task.status === 'IN_PROGRESS',
  ).length;
  return Math.round(
    ((completedCount + inProgressCount * 0.45) / tasks.length) * 100,
  );
}

function extractMemberInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((segment) => segment.length > 0);
  if (parts.length === 0) {
    return 'FT';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function buildCrewInitials(
  crewMembers: readonly ProjectCrewMember[],
): readonly string[] {
  const activeTechs = crewMembers.filter(
    (member) => member.role === 'TECH' && member.isActive,
  );
  const pool =
    activeTechs.length > 0
      ? activeTechs
      : crewMembers.filter((member) => member.isActive);

  if (pool.length <= 4) {
    return pool.map((member) => extractMemberInitials(member.fullName));
  }

  const firstThree = pool
    .slice(0, 3)
    .map((member) => extractMemberInitials(member.fullName));
  return [...firstThree, `+${pool.length - 3}`];
}

export function resolveProjectProgress(project: ProjectRecord): number {
  if (project.tasks.length > 0) {
    return computeProgressPercent(project.tasks);
  }
  if (typeof project.progressPercent === 'number') {
    return Math.max(0, Math.min(100, Math.round(project.progressPercent)));
  }
  return project.status === 'COMPLETED' ? 100 : 0;
}

export function mapProjectSummary(project: ProjectRecord): ProjectSummaryDto {
  const activeTechCount = project.crewMembers.filter(
    (member) => member.role === 'TECH' && member.isActive,
  ).length;
  const signedActas = project.actas.filter(
    (acta) => acta.status === 'SIGNED',
  ).length;
  const lastActaCode =
    project.actas[0]?.code ?? project.lastActaCode ?? null;

  return {
    id: project.id,
    tenantId: project.tenantId,
    code: project.code,
    name: project.name,
    clientName: project.clientName,
    description: project.description,
    status: project.status,
    progressPercent: resolveProjectProgress(project),
    assignedTechniciansCount: activeTechCount,
    crewInitials: buildCrewInitials(project.crewMembers),
    signedActasCount: signedActas,
    lastActaCode,
    evidencesCount: project.evidences.length,
    city: project.location.city,
    address: project.location.address,
    country: project.location.country,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

export function mapProjectDetail(
  project: ProjectRecord,
  role: ProjectUserRole,
): ProjectDetailDto {
  const permissions = resolveRolePermissions(role);
  const summary = mapProjectSummary(project);

  return {
    id: project.id,
    tenantId: project.tenantId,
    code: project.code,
    name: project.name,
    clientName: project.clientName,
    description: project.description,
    status: project.status,
    progressPercent: summary.progressPercent,
    assignedTechniciansCount: summary.assignedTechniciansCount,
    signedActasCount: summary.signedActasCount,
    evidencesCount: summary.evidencesCount,
    qrInviteCode: permissions.canManageCrewQr ? project.qrInviteCode : null,
    invitePlateCode: permissions.canManageCrewQr
      ? (project.invitePlateCode ?? null)
      : null,
    location: project.location,
    crewMembers: project.crewMembers,
    assignableUsers: project.assignableUsers ?? project.crewMembers,
    pendingMembers: permissions.canManageMembers
      ? (project.pendingMembers ?? [])
      : [],
    tasks: project.tasks,
    actas: project.actas,
    evidences: project.evidences,
    activities: project.activities,
    tenantContext: {
      ...project.tenantContext,
      planCode: permissions.canManageBilling
        ? project.tenantContext.planCode
        : null,
      subscriptionStatus: permissions.canManageBilling
        ? project.tenantContext.subscriptionStatus
        : null,
    },
    settings: project.settings ?? {
      ...DEFAULT_PROJECT_SETTINGS,
      projectLocationEnabled:
        project.location.latitude !== null &&
        project.location.longitude !== null,
      projectLatitude: project.location.latitude,
      projectLongitude: project.location.longitude,
      projectAddress: project.location.address,
    },
    permissions,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}
