import type {
  ProjectEvidenceItem,
  ProjectLocationInfo,
  ProjectRecord,
  ProjectStatus,
  ProjectTaskItem,
  ProjectTaskStatus,
} from '../entities/project.entity.js';

export const PROJECTS_REPOSITORY_PORT = Symbol('PROJECTS_REPOSITORY_PORT');

export interface CreateProjectPersistenceInput {
  readonly tenantId: string;
  readonly name: string;
  readonly clientName: string;
  readonly description: string;
  readonly location: ProjectLocationInfo;
  readonly actorName: string;
}

export interface UpdateProjectPersistenceInput {
  readonly name?: string;
  readonly clientName?: string;
  readonly description?: string;
  readonly status?: ProjectStatus;
  readonly address?: string;
  readonly city?: string;
  readonly country?: string;
  readonly referenceNotes?: string;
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

export interface ProjectsRepositoryPort {
  listByTenant(tenantId: string): Promise<readonly ProjectRecord[]>;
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
}
