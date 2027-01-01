import {
  DEFAULT_PROJECT_SETTINGS,
  isUserApprovedProjectMember,
  type ProjectActor,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type { ProjectSettingsDto } from '../dto/project.dto.js';

export class GetProjectSettingsUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
  ): Promise<ProjectSettingsDto> {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo administradores y supervisores pueden consultar la configuración del proyecto.',
      );
    }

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
          'No tienes permisos para consultar la configuración de un proyecto de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedId);
    }

    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía activa en este proyecto para consultar su configuración.',
      );
    }

    const settings = project.settings ?? {
      ...DEFAULT_PROJECT_SETTINGS,
      projectLocationEnabled:
        project.location.latitude !== null &&
        project.location.longitude !== null,
      projectLatitude: project.location.latitude,
      projectLongitude: project.location.longitude,
      projectAddress: project.location.address,
    };

    return {
      projectId: project.id,
      description: project.description,
      ...settings,
    };
  }
}
