export type ProjectUserRole = 'ADMIN' | 'SUPERVISOR' | 'TECH';

export type ProjectStatus = 'ACTIVE' | 'PAUSED' | 'COMPLETED';
export type ProjectTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';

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

export interface ProjectTaskItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly status: ProjectTaskStatus;
  readonly assignedToUserId: string | null;
  readonly assignedToName: string | null;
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
  readonly planCode: 'BASIC' | 'PRO' | 'PRO_PLUS' | null;
  readonly subscriptionStatus: string | null;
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
}

export interface ProjectRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly description: string;
  readonly status: ProjectStatus;
  readonly qrInviteCode: string;
  readonly invitePlateCode?: string;
  readonly location: ProjectLocationInfo;
  readonly crewMembers: readonly ProjectCrewMember[];
  readonly tasks: readonly ProjectTaskItem[];
  readonly actas: readonly ProjectActaItem[];
  readonly evidences: readonly ProjectEvidenceItem[];
  readonly activities: readonly ProjectActivityItem[];
  readonly tenantContext: ProjectTenantContext;
  readonly createdAt: string;
  readonly updatedAt: string;
}
