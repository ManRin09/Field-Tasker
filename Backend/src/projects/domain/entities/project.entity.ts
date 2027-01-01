export type ProjectUserRole = 'ADMIN' | 'SUPERVISOR' | 'TECH';

export type ProjectStatus =
  | 'ACTIVE'
  | 'PENDING_SIGNATURE'
  | 'PAUSED'
  | 'COMPLETED';
export type ProjectTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TaskFormFieldType =
  | 'DATE'
  | 'TIME'
  | 'TEXT'
  | 'INTEGER'
  | 'DECIMAL'
  | 'SINGLE_SELECT'
  | 'MULTI_SELECT'
  | 'PHOTO'
  | 'FILE';

export interface TaskFormFieldConfig {
  readonly dateMode?: 'manual' | 'auto';
  readonly multiline?: boolean;
  readonly options?: readonly string[];
  readonly multiple?: boolean;
  readonly maxFiles?: number;
}

export interface TaskFormFieldDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly required: boolean;
  readonly order: number;
  readonly type: TaskFormFieldType;
  readonly config: TaskFormFieldConfig | null;
}

export interface TaskSubmissionFileItem {
  readonly id: string;
  readonly submissionId: string;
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
  readonly downloadUrl: string;
  readonly createdAt: string;
}

export interface TaskSubmissionRecord {
  readonly id: string;
  readonly taskId: string;
  readonly projectId: string;
  readonly clientGeneratedId: string | null;
  readonly answers: Readonly<Record<string, unknown>>;
  readonly notes: string;
  readonly submittedByUserId: string | null;
  readonly submittedByName: string;
  readonly submittedAt: string;
  readonly files: readonly TaskSubmissionFileItem[];
}

export interface ProjectActor {
  readonly userId: string;
  readonly tenantId: string;
  readonly role: ProjectUserRole;
  readonly email: string;
}

export interface ProjectCrewMember {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: ProjectUserRole;
  readonly isActive: boolean;
}

export interface ProjectPendingMember {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: ProjectUserRole;
  readonly status: 'PENDING';
  readonly requestedAt: string;
}

export type TaskFormAnswerValue = string | number | boolean;

export interface ProjectTaskFormResponse {
  readonly id: string;
  readonly taskId: string;
  readonly formName: string;
  readonly answers: Readonly<Record<string, TaskFormAnswerValue>>;
  readonly notes: string;
  readonly submittedByUserId: string;
  readonly submittedByName: string;
  readonly submittedAt: string;
}

export interface ProjectTaskItem {
  readonly id: string;
  readonly projectId?: string;
  readonly clientGeneratedId?: string | null;
  readonly title: string;
  readonly description: string;
  readonly status: ProjectTaskStatus;
  readonly priority?: TaskPriority;
  readonly dueDate?: string | null;
  readonly assignedToUserId: string | null;
  readonly assignedToName: string | null;
  readonly assignedToRole?: ProjectUserRole | null;
  readonly fields?: readonly TaskFormFieldDefinition[];
  readonly submissionsCount?: number;
  readonly formResponses?: readonly ProjectTaskFormResponse[];
  readonly createdAt?: string;
  readonly updatedAt: string;
}

export interface ProjectActaItem {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly clientSignerName: string;
  readonly signedAt: string;
  readonly status: 'SIGNED' | 'DRAFT';
  readonly pdfUrl: string;
}

export interface ProjectEvidenceItem {
  readonly id: string;
  readonly title: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly uploadedByName: string;
  readonly uploadedAt: string;
  readonly taskId: string | null;
}

export interface ProjectActivityItem {
  readonly id: string;
  readonly type: 'EVIDENCE' | 'TASK' | 'ACTA' | 'CREW' | 'PROJECT';
  readonly actorName: string;
  readonly summary: string;
  readonly occurredAt: string;
}

export interface ProjectLocationInfo {
  readonly address: string;
  readonly city: string;
  readonly country: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly referenceNotes: string;
}

export interface ProjectTenantContext {
  readonly tenantId: string;
  readonly companyName: string;
  readonly planCode: 'LITE' | 'PRO' | 'PRO_PLUS' | null;
  readonly subscriptionStatus: string | null;
}

export interface ProjectSettingsConfig {
  readonly fileLimitEnabled: boolean;
  readonly fileMaxSizeMb: number | null;
  readonly photoLimitEnabled: boolean;
  readonly photoMaxSizeMb: number | null;
  readonly projectLocationEnabled: boolean;
  readonly projectLatitude: number | null;
  readonly projectLongitude: number | null;
  readonly projectAddress: string;
  readonly teamLocationTrackingEnabled: boolean;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettingsConfig = {
  fileLimitEnabled: false,
  fileMaxSizeMb: null,
  photoLimitEnabled: false,
  photoMaxSizeMb: null,
  projectLocationEnabled: false,
  projectLatitude: null,
  projectLongitude: null,
  projectAddress: '',
  teamLocationTrackingEnabled: false,
};

export interface ProjectMemberLocationRecord {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: ProjectUserRole;
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy: number | null;
  readonly recordedAt: string;
}

export type InvitedCrewRole = 'TECH' | 'SUPERVISOR';

export interface ProjectInviteMatch {
  readonly projectId: string;
  readonly projectCode: string;
  readonly projectName: string;
  readonly tenantId: string;
  readonly companyName: string;
  readonly tenantActive: boolean;
  readonly qrInviteCode: string;
  readonly invitePlateCode: string;
  readonly inviteId?: string;
  readonly assignedRole?: InvitedCrewRole;
}

export interface ProjectRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly description: string;
  readonly status: ProjectStatus;
  readonly progressPercent?: number;
  readonly lastActaCode?: string | null;
  readonly qrInviteCode: string;
  readonly invitePlateCode?: string;
  readonly location: ProjectLocationInfo;
  readonly assignedMemberIds?: readonly string[];
  readonly pendingMembers?: readonly ProjectPendingMember[];
  readonly crewMembers: readonly ProjectCrewMember[];
  readonly assignableUsers?: readonly ProjectCrewMember[];
  readonly tasks: readonly ProjectTaskItem[];
  readonly actas: readonly ProjectActaItem[];
  readonly evidences: readonly ProjectEvidenceItem[];
  readonly activities: readonly ProjectActivityItem[];
  readonly tenantContext: ProjectTenantContext;
  readonly settings?: ProjectSettingsConfig;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function isUserApprovedProjectMember(
  project: ProjectRecord,
  userId: string,
): boolean {
  return Boolean(project.assignedMemberIds?.includes(userId));
}

export function isTechAssignedToProject(
  project: ProjectRecord,
  userId: string,
): boolean {
  return isUserApprovedProjectMember(project, userId);
}

export function canTechRespondToTask(
  project: ProjectRecord,
  task: ProjectTaskItem,
  userId: string,
): boolean {
  if (!isUserApprovedProjectMember(project, userId)) {
    return false;
  }
  return task.assignedToUserId === null || task.assignedToUserId === userId;
}

const VALID_TASK_STATUS_TRANSITIONS: Readonly<
  Record<ProjectTaskStatus, readonly ProjectTaskStatus[]>
> = {
  PENDING: ['PENDING', 'IN_PROGRESS', 'COMPLETED'],
  IN_PROGRESS: ['IN_PROGRESS', 'PENDING', 'COMPLETED'],
  COMPLETED: ['COMPLETED', 'IN_PROGRESS'],
};

export function isValidTaskStatusTransition(
  from: ProjectTaskStatus,
  to: ProjectTaskStatus,
): boolean {
  return VALID_TASK_STATUS_TRANSITIONS[from].includes(to);
}
