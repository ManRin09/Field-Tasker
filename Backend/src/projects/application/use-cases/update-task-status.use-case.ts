import {
  canTechRespondToTask,
  isUserApprovedProjectMember,
  isValidTaskStatusTransition,
  type ProjectActor,
  type ProjectRecord,
  type ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  InvalidTaskStatusTransitionError,
  ProjectForbiddenError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type { UpdateTaskStatusInputDto } from '../dto/project.dto.js';

export class UpdateTaskStatusUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    taskId: string,
    input: UpdateTaskStatusInputDto,
  ): Promise<ProjectTaskItem> {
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
          'No tienes permisos para operar sobre tareas de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedProjectId);
    }

    const task = project.tasks.find((item) => item.id === normalizedTaskId);
    if (!task) {
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.applyStatusChange(actor, project, task, input);
  }

  async executeByTaskId(
    actor: ProjectActor,
    taskId: string,
    input: UpdateTaskStatusInputDto,
  ): Promise<ProjectTaskItem> {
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
          'No tienes permisos para operar sobre tareas de otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.applyStatusChange(actor, found.project, found.task, input);
  }

  private async applyStatusChange(
    actor: ProjectActor,
    project: ProjectRecord,
    task: ProjectTaskItem,
    input: UpdateTaskStatusInputDto,
  ): Promise<ProjectTaskItem> {
    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía aprobada para actualizar tareas de este proyecto.',
      );
    }

    if (
      actor.role === 'TECH' &&
      !canTechRespondToTask(project, task, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'Un técnico solo puede cambiar el estado de sus propias tareas asignadas.',
      );
    }

    if (!isValidTaskStatusTransition(task.status, input.status)) {
      throw new InvalidTaskStatusTransitionError(task.status, input.status);
    }

    const updated = await this.projectsRepository.updateTaskStatusInTenant(
      project.id,
      actor.tenantId,
      task.id,
      input.status,
      actor.email,
    );

    if (!updated) {
      throw new ProjectTaskNotFoundError(task.id);
    }

    return updated;
  }
}
