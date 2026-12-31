import {
  canTechRespondToTask,
  isTechAssignedToProject,
  isUserApprovedProjectMember,
  type ProjectActor,
  type ProjectEvidenceItem,
  type ProjectRecord,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type { UploadEvidenceInputDto } from '../dto/project.dto.js';

export interface EvidenceActasRegistrationInput {
  readonly tenantId: string;
  readonly projectId: string;
  readonly taskId: string | null;
  readonly taskName: string | null;
  readonly evidenceId: string;
  readonly title: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly uploadedById: string;
  readonly uploadedByName: string;
}

export class UploadProjectEvidenceUseCase {
  constructor(
    private readonly projectsRepository: ProjectsRepositoryPort,
    private readonly registerEvidenceInActas?: (
      input: EvidenceActasRegistrationInput,
    ) => Promise<void>,
  ) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    input: UploadEvidenceInputDto,
  ): Promise<ProjectEvidenceItem> {
    const normalizedId = projectId.trim();
    const project = await this.projectsRepository.findByIdInTenant(
      normalizedId,
      actor.tenantId,
    );

    if (!project) {
      const existsOutside = await this.projectsRepository.existsOutsideTenant(
        normalizedId,
        actor.tenantId,
      );
      if (existsOutside) {
        throw new ProjectForbiddenError(
          'No tienes permisos para subir evidencia en un proyecto de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedId);
    }

    return this.persistEvidence(actor, project, input);
  }

  async executeForTask(
    actor: ProjectActor,
    taskId: string,
    input: UploadEvidenceInputDto,
  ): Promise<ProjectEvidenceItem> {
    const normalizedTaskId = taskId.trim();
    const found = await this.projectsRepository.findTaskByIdInTenant?.(
      normalizedTaskId,
      actor.tenantId,
    );

    if (!found) {
      const existsOutside =
        await this.projectsRepository.existsTaskOutsideTenant?.(
          normalizedTaskId,
          actor.tenantId,
        );
      if (existsOutside) {
        throw new ProjectForbiddenError(
          'No tienes permisos para subir evidencia en una tarea de otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.persistEvidence(actor, found.project, {
      ...input,
      taskId: found.task.id,
    });
  }

  private async persistEvidence(
    actor: ProjectActor,
    project: ProjectRecord,
    input: UploadEvidenceInputDto,
  ): Promise<ProjectEvidenceItem> {
    const taskId = input.taskId?.trim() || null;

    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía aprobada para subir evidencia en este proyecto.',
      );
    }

    const matchedTask = taskId
      ? project.tasks.find((item) => item.id === taskId)
      : undefined;

    if (taskId) {
      if (!matchedTask) {
        throw new ProjectTaskNotFoundError(taskId);
      }
      if (
        actor.role === 'TECH' &&
        !canTechRespondToTask(project, matchedTask, actor.userId)
      ) {
        throw new ProjectForbiddenError(
          'Un técnico solo puede adjuntar evidencia a sus tareas asignadas.',
        );
      }
    } else if (
      actor.role === 'TECH' &&
      !isTechAssignedToProject(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'Un técnico solo puede adjuntar evidencia en proyectos en los que está asignado.',
      );
    }

    const created = await this.projectsRepository.addEvidenceInTenant(
      project.id,
      actor.tenantId,
      {
        title: input.title.trim(),
        fileName: input.fileName.trim(),
        mimeType: input.mimeType.trim(),
        sizeBytes: input.sizeBytes,
        taskId,
        uploadedByName: actor.email,
      },
    );

    if (!created) {
      throw new ProjectNotFoundError(project.id);
    }

    if (this.registerEvidenceInActas) {
      await this.registerEvidenceInActas({
        tenantId: actor.tenantId,
        projectId: project.id,
        taskId,
        taskName: matchedTask?.title ?? null,
        evidenceId: created.id,
        title: created.title,
        fileName: created.fileName,
        mimeType: created.mimeType,
        sizeBytes: created.sizeBytes,
        uploadedById: actor.userId,
        uploadedByName: created.uploadedByName,
      });
    }

    return created;
  }
}
