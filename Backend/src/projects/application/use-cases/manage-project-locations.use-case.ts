import {
  isUserApprovedProjectMember,
  type ProjectActor,
} from '../../domain/entities/project.entity.js';
import {
  InvalidProjectSettingsError,
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type {
  ProjectMemberLocationDto,
  ReportMemberLocationInputDto,
} from '../dto/project.dto.js';

export class ManageProjectLocationsUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async reportOwnLocation(
    actor: ProjectActor,
    projectId: string,
    input: ReportMemberLocationInputDto,
  ): Promise<ProjectMemberLocationDto> {
    if (actor.role !== 'TECH' && actor.role !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo técnicos y supervisores reportan ubicación de equipo en este proyecto.',
      );
    }

    if (
      !Number.isFinite(input.latitude) ||
      input.latitude < -90 ||
      input.latitude > 90
    ) {
      throw new InvalidProjectSettingsError(
        'La latitud debe ser un número entre -90 y 90.',
      );
    }
    if (
      !Number.isFinite(input.longitude) ||
      input.longitude < -180 ||
      input.longitude > 180
    ) {
      throw new InvalidProjectSettingsError(
        'La longitud debe ser un número entre -180 y 180.',
      );
    }
    if (
      input.accuracy !== undefined &&
      input.accuracy !== null &&
      (!Number.isFinite(input.accuracy) || input.accuracy < 0)
    ) {
      throw new InvalidProjectSettingsError(
        'La precisión GPS (accuracy) debe ser un número mayor o igual a 0.',
      );
    }

    const project = await this.requireProjectInTenant(actor, projectId);
    if (!isUserApprovedProjectMember(project, actor.userId)) {
      throw new ProjectForbiddenError(
        'Tu cuenta no se encuentra activa en este proyecto para reportar ubicación.',
      );
    }

    if (!project.settings?.teamLocationTrackingEnabled) {
      throw new ProjectForbiddenError(
        'El seguimiento de ubicación del equipo está desactivado en este proyecto.',
      );
    }

    if (!this.projectsRepository.upsertMemberLocationInTenant) {
      throw new ProjectForbiddenError(
        'El almacenamiento de ubicaciones no está disponible.',
      );
    }

    const saved = await this.projectsRepository.upsertMemberLocationInTenant(
      project.id,
      actor.tenantId,
      actor.userId,
      {
        latitude: input.latitude,
        longitude: input.longitude,
        accuracy:
          input.accuracy !== undefined && input.accuracy !== null
            ? input.accuracy
            : null,
      },
    );

    if (!saved) {
      throw new ProjectNotFoundError(project.id);
    }

    return saved;
  }

  async listTeamLocations(
    actor: ProjectActor,
    projectId: string,
  ): Promise<readonly ProjectMemberLocationDto[]> {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo administradores y supervisores pueden consultar las ubicaciones del equipo.',
      );
    }

    const project = await this.requireProjectInTenant(actor, projectId);

    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía activa en este proyecto para consultar ubicaciones.',
      );
    }

    if (!project.settings?.teamLocationTrackingEnabled) {
      throw new ProjectForbiddenError(
        'El seguimiento de ubicación del equipo está desactivado en este proyecto.',
      );
    }

    if (!this.projectsRepository.listActiveTeamLocationsInTenant) {
      return [];
    }

    return this.projectsRepository.listActiveTeamLocationsInTenant(
      project.id,
      actor.tenantId,
    );
  }

  private async requireProjectInTenant(actor: ProjectActor, projectId: string) {
    const normalizedId = projectId.trim();
    const project = await this.projectsRepository.findByIdInTenant(
      normalizedId,
      actor.tenantId,
    );
    if (project) {
      return project;
    }

    const existsOutside = await this.projectsRepository.existsOutsideTenant(
      normalizedId,
      actor.tenantId,
    );
    if (existsOutside) {
      throw new ProjectForbiddenError(
        'No tienes permisos para acceder a un proyecto de otra empresa.',
      );
    }

    throw new ProjectNotFoundError(normalizedId);
  }
}
