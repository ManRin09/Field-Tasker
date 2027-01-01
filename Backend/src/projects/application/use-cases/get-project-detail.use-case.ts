import type { StorageSettingsService } from '../../../storage/application/services/storage-settings.service.js';
import {
  isUserApprovedProjectMember,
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
  constructor(
    private readonly projectsRepository: ProjectsRepositoryPort,
    private readonly storageSettingsService?: StorageSettingsService,
  ) {}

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
      (actor.role === 'SUPERVISOR' || actor.role === 'TECH') &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía aprobada para acceder a este proyecto.',
      );
    }

    const detail = mapProjectDetail(project, actor.role);
    if (!this.storageSettingsService) {
      return detail;
    }

    const storagePolicy = await this.storageSettingsService.getSettings(
      actor.tenantId,
    );
    return { ...detail, storagePolicy };
  }
}
