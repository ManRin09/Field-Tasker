import { UserRole } from '../core/models/auth.model';
import type { StoragePolicySettings } from './storage-settings.model';

export type ProjectStatus = 'ACTIVE' | 'PENDING_SIGNATURE' | 'PAUSED' | 'COMPLETED';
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

export interface TaskFormField {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly required: boolean;
  readonly order: number;
  readonly type: TaskFormFieldType;
  readonly config: TaskFormFieldConfig | null;
}

export interface TaskSubmissionFile {
  readonly id: string;
  readonly submissionId: string;
  readonly fieldId: string;
  readonly fieldType: TaskFormFieldType;
  readonly originalName: string;
  readonly storagePath: string;
  readonly disk: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly downloadUrl: string;
  readonly createdAt: string;
}

export interface TaskSubmission {
  readonly id: string;
  readonly taskId: string;
  readonly projectId: string;
  readonly clientGeneratedId: string | null;
  readonly answers: Readonly<Record<string, unknown>>;
  readonly notes: string;
  readonly submittedByUserId: string | null;
  readonly submittedByName: string;
  readonly submittedAt: string;
  readonly files: readonly TaskSubmissionFile[];
}

export interface ProjectSummary {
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

export interface ProjectCrewMember {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: UserRole;
  readonly isActive: boolean;
}

export interface ProjectPendingMember {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: UserRole;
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
  readonly assignedToRole?: UserRole | null;
  readonly fields?: readonly TaskFormField[];
  readonly submissionsCount?: number;
  readonly formResponses?: readonly ProjectTaskFormResponse[];
  readonly createdAt?: string;
  readonly updatedAt: string;
}

export interface TaskDetail extends ProjectTaskItem {
  readonly projectId: string;
  readonly projectCode: string;
  readonly projectName: string;
  readonly fields: readonly TaskFormField[];
  readonly submissionsCount: number;
  readonly storagePolicy?: StoragePolicySettings;
  readonly projectSettings?: ProjectSettingsConfig;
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

export interface ProjectSettingsResponse extends ProjectSettingsConfig {
  readonly projectId: string;
  readonly description: string;
}

export interface ProjectMemberLocation {
  readonly userId: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: UserRole;
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy: number | null;
  readonly recordedAt: string;
}

export interface ReportMemberLocationPayload {
  readonly latitude: number;
  readonly longitude: number;
  readonly accuracy?: number | null;
}

export interface ProjectDetailPermissions {
  readonly canEditProject: boolean;
  readonly canDeleteProject: boolean;
  readonly canManageSettings: boolean;
  readonly canManageCrewQr: boolean;
  readonly canManageMembers?: boolean;
  readonly canManageBilling: boolean;
  readonly canAssignTasks: boolean;
  readonly canEditTasks?: boolean;
  readonly canDeleteTask?: boolean;
  readonly canRespondToTasks?: boolean;
  readonly canUpdateAssignedTaskStatus: boolean;
  readonly canUploadEvidence: boolean;
}

export interface ProjectDetail {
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
  readonly pendingMembers?: readonly ProjectPendingMember[];
  readonly tasks: readonly ProjectTaskItem[];
  readonly actas: readonly ProjectActaItem[];
  readonly evidences: readonly ProjectEvidenceItem[];
  readonly activities: readonly ProjectActivityItem[];
  readonly tenantContext: {
    readonly tenantId: string;
    readonly companyName: string;
    readonly planCode: 'LITE' | 'PRO' | 'PRO_PLUS' | null;
    readonly subscriptionStatus: string | null;
  };
  readonly settings?: ProjectSettingsConfig;
  readonly storagePolicy?: StoragePolicySettings;
  readonly permissions: ProjectDetailPermissions;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ListProjectsQuery {
  readonly search?: string;
  readonly status?: ProjectStatus;
}

export interface CreateProjectPayload {
  readonly name: string;
  readonly clientName?: string;
  readonly description?: string;
  readonly status?: ProjectStatus;
  readonly progressPercent?: number;
  readonly address?: string;
  readonly city?: string;
  readonly country?: string;
  readonly projectLocationEnabled?: boolean;
  readonly projectLatitude?: number | null;
  readonly projectLongitude?: number | null;
  readonly projectAddress?: string;
}

export interface UpdateProjectSettingsPayload {
  readonly name?: string;
  readonly clientName?: string;
  readonly description?: string;
  readonly status?: ProjectStatus;
  readonly progressPercent?: number;
  readonly address?: string;
  readonly city?: string;
  readonly country?: string;
  readonly referenceNotes?: string;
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

export interface TaskFormFieldPayload {
  readonly id?: string;
  readonly label: string;
  readonly description?: string;
  readonly required?: boolean;
  readonly order?: number;
  readonly type: TaskFormFieldType;
  readonly config?: TaskFormFieldConfig | null;
}

export interface CreateProjectTaskPayload {
  readonly title: string;
  readonly description?: string;
  readonly status?: ProjectTaskStatus;
  readonly priority?: TaskPriority;
  readonly dueDate?: string | null;
  readonly clientGeneratedId?: string;
  readonly assignedToUserId?: string | null;
  readonly fields?: readonly TaskFormFieldPayload[];
}

export interface UpdateProjectTaskPayload {
  readonly title?: string;
  readonly description?: string;
  readonly status?: ProjectTaskStatus;
  readonly priority?: TaskPriority;
  readonly dueDate?: string | null;
  readonly clientGeneratedId?: string;
  readonly assignedToUserId?: string | null;
  readonly fields?: readonly TaskFormFieldPayload[];
}

export interface ListProjectTasksQuery {
  readonly status?: ProjectTaskStatus;
  readonly assignedToUserId?: string;
  readonly search?: string;
}

export interface CreateTaskSubmissionPayload {
  readonly answers: Readonly<Record<string, unknown>>;
  readonly notes?: string;
  readonly clientGeneratedId?: string;
}

export interface UploadEvidencePayload {
  readonly title: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly taskId?: string;
}

export interface SubmitTaskFormResponsePayload {
  readonly formName?: string;
  readonly answers: Readonly<Record<string, TaskFormAnswerValue>>;
  readonly notes?: string;
}

export interface RotateQrInviteResponse {
  readonly projectId: string;
  readonly qrInviteCode: string;
  readonly qrJoinUrl?: string;
  readonly qrDataUrl?: string;
}

export interface ProjectInviteQrJsonResponse {
  readonly inviteId: string;
  readonly projectId: string;
  readonly code: string;
  readonly joinUrl: string;
  readonly mimeType: 'image/png';
  readonly qrDataUrl: string;
  readonly qrBase64: string;
}

export interface ProjectInvitePreview {
  readonly projectId: string;
  readonly projectCode: string;
  readonly projectName: string;
  readonly companyName: string;
  readonly qrInviteCode: string;
  readonly invitePlateCode: string;
  readonly allowedRoles: readonly ('TECH' | 'SUPERVISOR')[];
  readonly requiresPayment: false;
}

export type ProjectMemberApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface InvitePreviewResponse {
  readonly valid: true;
  readonly code: string;
  readonly plate: string;
  readonly companyName: string;
  readonly projectName: string;
  readonly roleAssigned: 'TECH' | 'SUPERVISOR';
  readonly requiresPayment: false;
}

export interface RedeemInviteResponse {
  readonly redeemed: true;
  readonly inviteId: string;
  readonly companyId: string;
  readonly companyName: string | null;
  readonly projectId: string;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly plate: string | null;
  readonly roleAssigned: 'TECH' | 'SUPERVISOR';
  readonly membershipStatus: ProjectMemberApprovalStatus;
  readonly usesCount: number;
  readonly maxUses: number;
}

export interface InviteStatusResponse {
  readonly hasRequest: boolean;
  readonly status: ProjectMemberApprovalStatus | null;
  readonly projectId: string | null;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly companyName: string | null;
  readonly plate: string | null;
  readonly role: UserRole;
  readonly requestedAt: string | null;
}

export interface JoinProjectByInvitePayload {
  readonly inviteCode: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly password: string;
  readonly role?: 'TECH' | 'SUPERVISOR';
}

export interface JoinProjectByInviteResponse {
  readonly userId: string;
  readonly tenantId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly companyName: string;
  readonly plate?: string;
  readonly email: string;
  readonly role: 'TECH' | 'SUPERVISOR';
  readonly membershipStatus?: ProjectMemberApprovalStatus;
  readonly accessToken?: string;
  readonly expiresIn?: string;
  readonly requiresPayment: false;
}
