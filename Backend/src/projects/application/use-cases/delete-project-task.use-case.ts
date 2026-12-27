import type { ProjectActor } from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';

export class DeleteProjectTaskUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    taskId: string,
  ): Promise<{ readonly deleted: true; readonly taskId: string }> {
    if (actor.role !== 'ADMIN') {
      throw new ProjectForbiddenError(
        'Solo un administrador puede eliminar tareas.',
      );
    }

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
          'No tienes permisos para eliminar tareas de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedProjectId);
    }

    const deleted = await this.projectsRepository.deleteTaskInTenant?.(
      project.id,
      actor.tenantId,
      normalizedTaskId,
      actor.email,
    );
    if (!deleted) {
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return { deleted: true, taskId: normalizedTaskId };
  }

  async executeByTaskId(
    actor: ProjectActor,
    taskId: string,
  ): Promise<{ readonly deleted: true; readonly taskId: string }> {
    if (actor.role !== 'ADMIN') {
      throw new ProjectForbiddenError(
        'Solo un administrador puede eliminar tareas.',
      );
    }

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
          'No tienes permisos para eliminar tareas de otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    const deleted = await this.projectsRepository.deleteTaskInTenant?.(
      found.project.id,
      actor.tenantId,
      normalizedTaskId,
      actor.email,
    );
    if (!deleted) {
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return { deleted: true, taskId: normalizedTaskId };
  }
}
