import type {
  ProjectActaItem,
  ProjectActivityItem,
  ProjectCrewMember,
  ProjectEvidenceItem,
  ProjectLocationInfo,
  ProjectRecord,
  ProjectStatus,
  ProjectTaskItem,
  ProjectTaskStatus,
  ProjectTenantContext,
  ProjectUserRole,
} from '../../domain/entities/project.entity.js';

export interface ProjectSummaryDto {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly status: ProjectStatus;
  readonly progressPercent: number;
  readonly assignedTechniciansCount: number;
  readonly signedActasCount: number;
  readonly evidencesCount: number;
  readonly city: string;
  readonly updatedAt: string;
}

export interface ProjectPermissionsDto {
  readonly canEditProject: boolean;
  readonly canDeleteProject: boolean;
  readonly canManageSettings: boolean;
  readonly canManageCrewQr: boolean;
  readonly canManageBilling: boolean;
  readonly canAssignTasks: boolean;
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
  readonly invitePlateCode?: string | null;
  readonly location: ProjectLocationInfo;
  readonly crewMembers: readonly ProjectCrewMember[];
  readonly tasks: readonly ProjectTaskItem[];
  readonly actas: readonly ProjectActaItem[];
  readonly evidences: readonly ProjectEvidenceItem[];
  readonly activities: readonly ProjectActivityItem[];
  readonly tenantContext: ProjectTenantContext;
  readonly permissions: ProjectPermissionsDto;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateProjectInputDto {
  readonly name: string;
  readonly clientName: string;
  readonly description?: string;
  readonly address?: string;
  readonly city?: string;
  readonly country?: string;
  readonly referenceNotes?: string;
}

export interface UpdateProjectInputDto {
  readonly name?: string;
  readonly clientName?: string;
  readonly description?: string;
  readonly status?: ProjectStatus;
  readonly address?: string;
  readonly city?: string;
  readonly country?: string;
  readonly referenceNotes?: string;
}

export interface CreateProjectTaskInputDto {
  readonly title: string;
  readonly description?: string;
  readonly assignedToUserId?: string;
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
  readonly email: string;
  readonly role: 'TECH' | 'SUPERVISOR';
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
        canManageBilling: true,
        canAssignTasks: true,
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
      };
    case 'SUPERVISOR':
      return {
        canEditProject: false,
        canDeleteProject: false,
        canManageSettings: false,
        canManageCrewQr: false,
        canManageBilling: false,
        canAssignTasks: true,
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
      };
    case 'TECH':
      return {
        canEditProject: false,
        canDeleteProject: false,
        canManageSettings: false,
        canManageCrewQr: false,
        canManageBilling: false,
        canAssignTasks: false,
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

export function mapProjectSummary(project: ProjectRecord): ProjectSummaryDto {
  const techCount = project.crewMembers.filter(
    (member) => member.role === 'TECH' && member.isActive,
  ).length;
  const signedActas = project.actas.filter(
    (acta) => acta.status === 'SIGNED',
  ).length;

  return {
    id: project.id,
    tenantId: project.tenantId,
    code: project.code,
    name: project.name,
    clientName: project.clientName,
    status: project.status,
    progressPercent: computeProgressPercent(project.tasks),
    assignedTechniciansCount: techCount || project.crewMembers.length,
    signedActasCount: signedActas,
    evidencesCount: project.evidences.length,
    city: project.location.city,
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
    permissions,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}
