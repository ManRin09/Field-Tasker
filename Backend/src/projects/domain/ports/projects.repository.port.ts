import type {
  InvitedCrewRole,
  ProjectEvidenceItem,
  ProjectInviteMatch,
  ProjectLocationInfo,
  ProjectRecord,
  ProjectStatus,
  ProjectTaskFormResponse,
  ProjectTaskItem,
  ProjectTaskStatus,
  ProjectUserRole,
  TaskFormAnswerValue,
} from '../entities/project.entity.js';

export interface RegisterInvitedMemberInput {
  readonly tenantId: string;
  readonly projectId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly passwordHash: string;
  readonly role: InvitedCrewRole;
  readonly inviteId?: string;
  readonly membershipStatus?: 'PENDING' | 'APPROVED';
}

export interface RegisteredInvitedMember {
  readonly userId: string;
  readonly tenantId: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: InvitedCrewRole;
}

export interface TenantProjectUsageStats {
  readonly projects: number;
  readonly evidencesThisMonth: number;
}

export const PROJECTS_REPOSITORY_PORT = Symbol('PROJECTS_REPOSITORY_PORT');

export interface ListProjectsFilters {
  readonly search?: string;
  readonly status?: ProjectStatus;
}

export interface CreateProjectPersistenceInput {
  readonly tenantId: string;
  readonly name: string;
  readonly clientName: string;
  readonly description: string;
  readonly status: ProjectStatus;
  readonly progressPercent: number;
  readonly location: ProjectLocationInfo;
  readonly actorName: string;
}

export interface UpdateProjectPersistenceInput {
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
}

export interface CreateProjectTaskPersistenceInput {
  readonly title: string;
  readonly description: string;
  readonly assignedToUserId: string | null;
  readonly actorName: string;
}

export interface UploadEvidencePersistenceInput {
  readonly title: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly taskId: string | null;
  readonly uploadedByName: string;
}

export interface SubmitTaskFormResponsePersistenceInput {
  readonly formName: string;
  readonly answers: Readonly<Record<string, TaskFormAnswerValue>>;
  readonly notes: string;
  readonly submittedByUserId: string;
  readonly submittedByName: string;
}

export interface TaskWithProjectContext {
  readonly project: ProjectRecord;
  readonly task: ProjectTaskItem;
}

export interface ProjectsRepositoryPort {
  listByTenant(
    tenantId: string,
    filters?: ListProjectsFilters,
  ): Promise<readonly ProjectRecord[]>;
  findByIdInTenant(
    projectId: string,
    tenantId: string,
  ): Promise<ProjectRecord | null>;
  existsOutsideTenant(projectId: string, tenantId: string): Promise<boolean>;
  createInTenant(input: CreateProjectPersistenceInput): Promise<ProjectRecord>;
  updateInTenant(
    projectId: string,
    tenantId: string,
    data: UpdateProjectPersistenceInput,
    actorName: string,
  ): Promise<ProjectRecord | null>;
  deleteInTenant(projectId: string, tenantId: string): Promise<boolean>;
  createTaskInTenant(
    projectId: string,
    tenantId: string,
    input: CreateProjectTaskPersistenceInput,
  ): Promise<ProjectTaskItem | null>;
  updateTaskStatusInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    status: ProjectTaskStatus,
    actorName: string,
  ): Promise<ProjectTaskItem | null>;
  addEvidenceInTenant(
    projectId: string,
    tenantId: string,
    input: UploadEvidencePersistenceInput,
  ): Promise<ProjectEvidenceItem | null>;
  rotateQrInviteCodeInTenant(
    projectId: string,
    tenantId: string,
    actorName: string,
  ): Promise<string | null>;
  findTaskByIdInTenant?(
    taskId: string,
    tenantId: string,
  ): Promise<TaskWithProjectContext | null>;
  existsTaskOutsideTenant?(
    taskId: string,
    tenantId: string,
  ): Promise<boolean>;
  addTaskFormResponseInTenant?(
    projectId: string,
    tenantId: string,
    taskId: string,
    input: SubmitTaskFormResponsePersistenceInput,
  ): Promise<ProjectTaskFormResponse | null>;
  deleteTaskInTenant?(
    projectId: string,
    tenantId: string,
    taskId: string,
    actorName: string,
  ): Promise<boolean>;
  findInviteByCode?(code: string): Promise<ProjectInviteMatch | null>;
  registerInvitedMember?(
    input: RegisterInvitedMemberInput,
  ): Promise<RegisteredInvitedMember>;
  updateMemberStatusInTenant?(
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
  } | null>;
  removeMemberInTenant?(
    projectId: string,
    tenantId: string,
    targetUserId: string,
    actorName: string,
  ): Promise<'REMOVED' | 'NOT_FOUND' | 'CANNOT_REMOVE_ADMIN'>;
  findMemberInTenant?(
    projectId: string,
    tenantId: string,
    targetUserId: string,
  ): Promise<{
    readonly projectId: string;
    readonly userId: string;
    readonly fullName: string;
    readonly role: ProjectUserRole;
    readonly status: 'PENDING' | 'APPROVED' | 'REJECTED';
  } | null>;
  updateMemberRoleInTenant?(
    projectId: string,
    tenantId: string,
    targetUserId: string,
    role: 'TECH' | 'SUPERVISOR',
    actorName: string,
  ): Promise<{
    readonly projectId: string;
    readonly userId: string;
    readonly role: 'TECH' | 'SUPERVISOR';
  } | null>;
  getTenantUsageStats?(tenantId: string): Promise<TenantProjectUsageStats>;
}
