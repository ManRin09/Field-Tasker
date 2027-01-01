import type { ProjectActor } from '../../domain/entities/project.entity.js';
import {
  InvalidProjectSettingsError,
  ProjectForbiddenError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import {
  type CreateProjectInputDto,
  mapProjectDetail,
  type ProjectDetailDto,
} from '../dto/project.dto.js';

function validateLatLngPair(
  lat: number | null | undefined,
  lng: number | null | undefined,
): { readonly latitude: number | null; readonly longitude: number | null } {
  const hasLat = lat !== undefined && lat !== null;
  const hasLng = lng !== undefined && lng !== null;

  if (hasLat !== hasLng) {
    throw new InvalidProjectSettingsError(
      'Debes proporcionar tanto la latitud como la longitud del proyecto.',
    );
  }
  if (!hasLat || !hasLng) {
    return { latitude: null, longitude: null };
  }
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new InvalidProjectSettingsError(
      'La latitud del proyecto debe ser un número entre -90 y 90.',
    );
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new InvalidProjectSettingsError(
      'La longitud del proyecto debe ser un número entre -180 y 180.',
    );
  }
  return { latitude: lat, longitude: lng };
}

export class CreateProjectUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    input: CreateProjectInputDto,
  ): Promise<ProjectDetailDto> {
    if (actor.role !== 'ADMIN') {
      throw new ProjectForbiddenError(
        'Solo un administrador puede crear proyectos.',
      );
    }

    const status = input.status ?? 'ACTIVE';
    const defaultProgress = status === 'COMPLETED' ? 100 : 0;
    const progressPercent =
      typeof input.progressPercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(input.progressPercent)))
        : defaultProgress;

    const coords = validateLatLngPair(
      input.projectLatitude,
      input.projectLongitude,
    );
    const hasCoords = coords.latitude !== null && coords.longitude !== null;
    const projectLocationEnabled =
      input.projectLocationEnabled === true && hasCoords;
    const resolvedAddress =
      input.projectAddress?.trim() || input.address?.trim() || '';

    const created = await this.projectsRepository.createInTenant({
      tenantId: actor.tenantId,
      name: input.name.trim(),
      clientName: input.clientName?.trim() ?? '',
      description: input.description?.trim() ?? '',
      status,
      progressPercent,
      location: {
        address: resolvedAddress,
        city: input.city?.trim() ?? '',
        country: input.country?.trim() || 'Colombia',
        latitude: projectLocationEnabled ? coords.latitude : null,
        longitude: projectLocationEnabled ? coords.longitude : null,
        referenceNotes: input.referenceNotes?.trim() ?? '',
      },
      settings: {
        fileLimitEnabled: false,
        fileMaxSizeMb: null,
        photoLimitEnabled: false,
        photoMaxSizeMb: null,
        projectLocationEnabled,
        projectLatitude: projectLocationEnabled ? coords.latitude : null,
        projectLongitude: projectLocationEnabled ? coords.longitude : null,
        projectAddress: resolvedAddress,
        teamLocationTrackingEnabled: false,
      },
      actorName: actor.email,
    });

    return mapProjectDetail(created, actor.role);
  }
}
