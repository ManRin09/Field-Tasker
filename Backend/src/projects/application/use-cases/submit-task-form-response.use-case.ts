import {
  canTechRespondToTask,
  isUserApprovedProjectMember,
  type ProjectActor,
  type ProjectRecord,
  type ProjectTaskFormResponse,
  type ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type { SubmitTaskFormResponseInputDto } from '../dto/project.dto.js';

export class SubmitTaskFormResponseUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    taskId: string,
    input: SubmitTaskFormResponseInputDto,
  ): Promise<ProjectTaskFormResponse> {
    const normalizedProjectId = projectId.trim();
    const normalizedTaskId = taskId.trim();

    const project = await this.projectsRepository.findByIdInTenant(
      normalizedProjectId,
      actor.tenantId,
    );
    if (!project) {
      const existsOutside = await this.projectsRepository.existsOutsideTenant(
        normalizedProjectId,
        actor.tenantId,
      );
      if (existsOutside) {
        throw new ProjectForbiddenError(
          'No tienes permisos para responder formularios de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedProjectId);
    }

    const task = project.tasks.find((item) => item.id === normalizedTaskId);
    if (!task) {
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.persistResponse(actor, project, task, input);
  }

  async executeByTaskId(
    actor: ProjectActor,
    taskId: string,
    input: SubmitTaskFormResponseInputDto,
  ): Promise<ProjectTaskFormResponse> {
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
          'No tienes permisos para responder formularios de otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.persistResponse(actor, found.project, found.task, input);
  }

  private async persistResponse(
    actor: ProjectActor,
    project: ProjectRecord,
    task: ProjectTaskItem,
    input: SubmitTaskFormResponseInputDto,
  ): Promise<ProjectTaskFormResponse> {
    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía aprobada para responder formularios de este proyecto.',
      );
    }

    if (
      actor.role === 'TECH' &&
      !canTechRespondToTask(project, task, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'Un técnico solo puede responder formularios de sus tareas asignadas.',
      );
    }

    const created = await this.projectsRepository.addTaskFormResponseInTenant?.(
      project.id,
      actor.tenantId,
      task.id,
      {
        formName: input.formName?.trim() || 'Reporte de campo',
        answers: input.answers,
        notes: input.notes?.trim() ?? '',
        submittedByUserId: actor.userId,
        submittedByName: actor.email,
      },
    );

    if (!created) {
      throw new ProjectTaskNotFoundError(task.id);
    }

    return created;
  }
}
