import type { ProjectActor } from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import {
  mapProjectDetail,
  type ProjectDetailDto,
  type UpdateProjectInputDto,
} from '../dto/project.dto.js';

export class UpdateProjectUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    input: UpdateProjectInputDto,
  ): Promise<ProjectDetailDto> {
    if (actor.role !== 'ADMIN') {
      throw new ProjectForbiddenError(
        'Solo un administrador puede modificar o configurar un proyecto.',
      );
    }

    const normalizedId = projectId.trim();
    const updated = await this.projectsRepository.updateInTenant(
      normalizedId,
      actor.tenantId,
      input,
      actor.email,
    );

    if (!updated) {
      const existsOutside = await this.projectsRepository.existsOutsideTenant(
        normalizedId,
        actor.tenantId,
      );
      if (existsOutside) {
        throw new ProjectForbiddenError(
          'No tienes permisos para modificar un proyecto de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedId);
    }

    return mapProjectDetail(updated, actor.role);
  }
}
