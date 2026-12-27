import type { ProjectActor } from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';

export class DeleteProjectUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
  ): Promise<{ readonly deleted: true; readonly projectId: string }> {
    if (actor.role !== 'ADMIN') {
      throw new ProjectForbiddenError(
        'Solo un administrador puede eliminar proyectos.',
      );
    }

    const normalizedId = projectId.trim();
    const deleted = await this.projectsRepository.deleteInTenant(
      normalizedId,
      actor.tenantId,
    );
    if (!deleted) {
      const existsOutside = await this.projectsRepository.existsOutsideTenant(
        normalizedId,
        actor.tenantId,
      );
      if (existsOutside) {
        throw new ProjectForbiddenError(
          'No tienes permisos para eliminar un proyecto de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedId);
    }

    return { deleted: true, projectId: normalizedId };
  }
}
