import type {
  InvitedCrewRole,
  ProjectEvidenceItem,
  ProjectInviteMatch,
  ProjectLocationInfo,
  ProjectMemberLocationRecord,
  ProjectRecord,
  ProjectSettingsConfig,
  ProjectStatus,
  ProjectTaskFormResponse,
  ProjectTaskItem,
  ProjectTaskStatus,
  ProjectUserRole,
  TaskFormAnswerValue,
  TaskFormFieldDefinition,
  TaskFormFieldType,
  TaskPriority,
  TaskSubmissionFileItem,
  TaskSubmissionRecord,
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
  readonly settings?: Partial<ProjectSettingsConfig>;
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
  readonly latitude?: number | null;
  readonly longitude?: number | null;
  readonly referenceNotes?: string;
  readonly lastActaCode?: string | null;
  readonly settings?: Partial<ProjectSettingsConfig>;
}

export interface ListProjectTasksFilters {
  readonly status?: ProjectTaskStatus;
  readonly assignedToUserId?: string;
  readonly search?: string;
}

export interface CreateProjectTaskPersistenceInput {
  readonly title: string;
  readonly description: string;
  readonly status?: ProjectTaskStatus;
  readonly priority?: TaskPriority;
  readonly dueDate?: Date | null;
  readonly clientGeneratedId?: string | null;
  readonly assignedToUserId: string | null;
  readonly createdByUserId?: string | null;
  readonly fields?: readonly TaskFormFieldDefinition[];
  readonly actorName: string;
}

export interface UpdateProjectTaskPersistenceInput {
  readonly title?: string;
  readonly description?: string;
  readonly status?: ProjectTaskStatus;
  readonly priority?: TaskPriority;
  readonly dueDate?: Date | null;
  readonly assignedToUserId?: string | null;
  readonly clientGeneratedId?: string | null;
  readonly fields?: readonly TaskFormFieldDefinition[];
}

export interface CreateTaskSubmissionFileInput {
  readonly fieldId: string;
  readonly fieldType: TaskFormFieldType;
  readonly originalName: string;
  readonly storagePath: string;
  readonly disk: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly originalSizeBytes?: number;
  readonly savedBytes?: number;
  readonly isCompressed?: boolean;
  readonly compressionEncoding?: string | null;
  readonly uploadedById: string | null;
}

export interface CreateTaskSubmissionPersistenceInput {
  readonly clientGeneratedId?: string | null;
  readonly answers: Readonly<Record<string, unknown>>;
  readonly notes: string;
  readonly submittedByUserId: string | null;
  readonly submittedByName: string;
  readonly files: readonly CreateTaskSubmissionFileInput[];
}

export interface AssignableUserMatch {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: ProjectUserRole;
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
  listProjectTasksInTenant?(
    projectId: string,
    tenantId: string,
    filters?: ListProjectTasksFilters,
  ): Promise<readonly ProjectTaskItem[]>;
  updateTaskInTenant?(
    projectId: string,
    tenantId: string,
    taskId: string,
    input: UpdateProjectTaskPersistenceInput,
    actorName: string,
  ): Promise<ProjectTaskItem | null>;
  findAssignableUserInProject?(
    projectId: string,
    tenantId: string,
    userId: string,
  ): Promise<AssignableUserMatch | null>;
  checkTenantStorageQuota?(
    tenantId: string,
    additionalBytes: number,
  ): Promise<boolean>;
  createTaskSubmissionInTenant?(
    projectId: string,
    tenantId: string,
    taskId: string,
    input: CreateTaskSubmissionPersistenceInput,
  ): Promise<TaskSubmissionRecord | null>;
  listTaskSubmissionsInTenant?(
    projectId: string,
    tenantId: string,
    taskId: string,
  ): Promise<readonly TaskSubmissionRecord[]>;
  findSubmissionFileInTenant?(
    taskId: string,
    submissionId: string,
    fileId: string,
    tenantId: string,
  ): Promise<TaskSubmissionFileItem | null>;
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
    readonly isActive?: boolean;
  } | null>;
  updateMemberActiveInTenant?(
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
  upsertMemberLocationInTenant?(
    projectId: string,
    tenantId: string,
    userId: string,
    input: {
      readonly latitude: number;
      readonly longitude: number;
      readonly accuracy: number | null;
    },
  ): Promise<ProjectMemberLocationRecord | null>;
  listActiveTeamLocationsInTenant?(
    projectId: string,
    tenantId: string,
  ): Promise<readonly ProjectMemberLocationRecord[]>;
  getTenantUsageStats?(tenantId: string): Promise<TenantProjectUsageStats>;
}
