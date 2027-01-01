import {
  DEFAULT_PROJECT_SETTINGS,
  type ProjectActor,
  type ProjectSettingsConfig,
} from '../../domain/entities/project.entity.js';
import {
  InvalidProjectSettingsError,
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type {
  ProjectsRepositoryPort,
  UpdateProjectPersistenceInput,
} from '../../domain/ports/projects.repository.port.js';
import {
  mapProjectDetail,
  type ProjectDetailDto,
  type UpdateProjectInputDto,
} from '../dto/project.dto.js';

const MAX_CONFIGURABLE_MB = 10_240;

function hasAnySettingsField(input: UpdateProjectInputDto): boolean {
  return (
    input.fileLimitEnabled !== undefined ||
    input.fileMaxSizeMb !== undefined ||
    input.photoLimitEnabled !== undefined ||
    input.photoMaxSizeMb !== undefined ||
    input.projectLocationEnabled !== undefined ||
    input.projectLatitude !== undefined ||
    input.projectLongitude !== undefined ||
    input.projectAddress !== undefined ||
    input.teamLocationTrackingEnabled !== undefined
  );
}

function validatePositiveSizeMb(
  enabled: boolean,
  value: number | null,
  label: string,
): void {
  if (enabled) {
    if (
      value === null ||
      !Number.isFinite(value) ||
      value <= 0 ||
      value > MAX_CONFIGURABLE_MB
    ) {
      throw new InvalidProjectSettingsError(
        `Cuando el límite de ${label} está activo, el tamaño máximo debe ser mayor a 0 y hasta ${MAX_CONFIGURABLE_MB} MB.`,
      );
    }
    return;
  }

  if (
    value !== null &&
    (!Number.isFinite(value) || value <= 0 || value > MAX_CONFIGURABLE_MB)
  ) {
    throw new InvalidProjectSettingsError(
      `El tamaño máximo de ${label} debe ser mayor a 0 y hasta ${MAX_CONFIGURABLE_MB} MB, o null.`,
    );
  }
}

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
    let persistenceInput: UpdateProjectPersistenceInput = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.clientName !== undefined
        ? { clientName: input.clientName }
        : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.progressPercent !== undefined
        ? { progressPercent: input.progressPercent }
        : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.country !== undefined ? { country: input.country } : {}),
      ...(input.referenceNotes !== undefined
        ? { referenceNotes: input.referenceNotes }
        : {}),
      ...(input.lastActaCode !== undefined
        ? { lastActaCode: input.lastActaCode }
        : {}),
    };

    if (hasAnySettingsField(input)) {
      const existing = await this.projectsRepository.findByIdInTenant(
        normalizedId,
        actor.tenantId,
      );
      if (!existing) {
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

      const currentSettings: ProjectSettingsConfig = {
        ...DEFAULT_PROJECT_SETTINGS,
        ...(existing.settings ?? {}),
      };

      const fileLimitEnabled =
        input.fileLimitEnabled ?? currentSettings.fileLimitEnabled;
      const fileMaxSizeMb =
        input.fileMaxSizeMb !== undefined
          ? input.fileMaxSizeMb
          : currentSettings.fileMaxSizeMb;
      const photoLimitEnabled =
        input.photoLimitEnabled ?? currentSettings.photoLimitEnabled;
      const photoMaxSizeMb =
        input.photoMaxSizeMb !== undefined
          ? input.photoMaxSizeMb
          : currentSettings.photoMaxSizeMb;
      const projectLocationEnabled =
        input.projectLocationEnabled ?? currentSettings.projectLocationEnabled;
      const projectLatitude =
        input.projectLatitude !== undefined
          ? input.projectLatitude
          : currentSettings.projectLatitude;
      const projectLongitude =
        input.projectLongitude !== undefined
          ? input.projectLongitude
          : currentSettings.projectLongitude;
      const projectAddress =
        input.projectAddress !== undefined
          ? input.projectAddress.trim()
          : currentSettings.projectAddress;
      const teamLocationTrackingEnabled =
        input.teamLocationTrackingEnabled ??
        currentSettings.teamLocationTrackingEnabled;

      validatePositiveSizeMb(fileLimitEnabled, fileMaxSizeMb, 'archivos');
      validatePositiveSizeMb(photoLimitEnabled, photoMaxSizeMb, 'fotos');

      const hasLat = projectLatitude !== null && projectLatitude !== undefined;
      const hasLng =
        projectLongitude !== null && projectLongitude !== undefined;

      if (hasLat !== hasLng) {
        throw new InvalidProjectSettingsError(
          'Debes proporcionar tanto la latitud como la longitud del proyecto.',
        );
      }
      if (hasLat && hasLng) {
        if (
          !Number.isFinite(projectLatitude) ||
          projectLatitude < -90 ||
          projectLatitude > 90
        ) {
          throw new InvalidProjectSettingsError(
            'La latitud del proyecto debe ser un número entre -90 y 90.',
          );
        }
        if (
          !Number.isFinite(projectLongitude) ||
          projectLongitude < -180 ||
          projectLongitude > 180
        ) {
          throw new InvalidProjectSettingsError(
            'La longitud del proyecto debe ser un número entre -180 y 180.',
          );
        }
      }

      const locationTouched =
        input.projectLocationEnabled !== undefined ||
        input.projectLatitude !== undefined ||
        input.projectLongitude !== undefined ||
        input.projectAddress !== undefined;

      persistenceInput = {
        ...persistenceInput,
        ...(locationTouched
          ? {
              latitude: projectLocationEnabled ? projectLatitude : null,
              longitude: projectLocationEnabled ? projectLongitude : null,
              ...(input.projectAddress !== undefined
                ? { address: projectAddress }
                : {}),
            }
          : {}),
        settings: {
          fileLimitEnabled,
          fileMaxSizeMb,
          photoLimitEnabled,
          photoMaxSizeMb,
          projectLocationEnabled,
          projectLatitude,
          projectLongitude,
          projectAddress,
          teamLocationTrackingEnabled,
        },
      };
    }

    const updated = await this.projectsRepository.updateInTenant(
      normalizedId,
      actor.tenantId,
      persistenceInput,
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
