import {
  isTechAssignedToProject,
  type ProjectActor,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import {
  mapProjectDetail,
  type ProjectDetailDto,
} from '../dto/project.dto.js';

export class GetProjectDetailUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
  ): Promise<ProjectDetailDto> {
    const normalizedId = projectId.trim();
    const project = await this.projectsRepository.findByIdInTenant(
      normalizedId,
      actor.tenantId,
    );

    if (!project) {
      const existsInOtherTenant =
        await this.projectsRepository.existsOutsideTenant(
          normalizedId,
          actor.tenantId,
        );
      if (existsInOtherTenant) {
        throw new ProjectForbiddenError(
          'No tienes permisos para acceder a un proyecto de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedId);
    }

    if (
      actor.role === 'TECH' &&
      !isTechAssignedToProject(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'Un técnico solo puede consultar proyectos en los que se encuentre asignado.',
      );
    }

    return mapProjectDetail(project, actor.role);
  }
}
