import type {
  ProjectActor,
  ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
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
      throw new ProjectNotFoundError(normalizedProjectId);
    }

    const task = project.tasks.find((item) => item.id === normalizedTaskId);
    if (!task) {
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    if (
      actor.role === 'TECH' &&
      task.assignedToUserId !== null &&
      task.assignedToUserId !== actor.userId
    ) {
      throw new ProjectForbiddenError(
        'Un técnico solo puede cambiar el estado de sus propias tareas asignadas.',
      );
    }

    const updated = await this.projectsRepository.updateTaskStatusInTenant(
      normalizedProjectId,
      actor.tenantId,
      normalizedTaskId,
      input.status,
      actor.email,
    );

    if (!updated) {
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return updated;
  }
}
