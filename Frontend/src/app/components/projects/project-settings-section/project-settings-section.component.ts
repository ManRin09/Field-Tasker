import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { finalize } from 'rxjs';
import { ApiRequestError } from '../../../core/models/auth.model';
import type {
  ProjectDetail,
  ProjectMemberLocation,
  ProjectSettingsConfig,
  ProjectStatus,
} from '../../../models/project-detail.model';
import { GeolocationRequestError, GeolocationService } from '../../../services/geolocation.service';
import { ProjectsService } from '../../../services/projects.service';
import { LeafletLocationMapComponent } from '../../maps/leaflet-location-map/leaflet-location-map.component';

const DEFAULT_SETTINGS: ProjectSettingsConfig = {
  fileLimitEnabled: false,
  fileMaxSizeMb: null,
  photoLimitEnabled: false,
  photoMaxSizeMb: null,
  projectLocationEnabled: false,
  projectLatitude: null,
  projectLongitude: null,
  projectAddress: '',
  teamLocationTrackingEnabled: false,
};

@Component({
  selector: 'app-project-settings-section',
  imports: [LeafletLocationMapComponent],
  templateUrl: './project-settings-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ProjectSettingsSectionComponent {
  private readonly projectsService = inject(ProjectsService);
  private readonly geolocationService = inject(GeolocationService);

  readonly project = input.required<ProjectDetail>();
  readonly canEdit = input<boolean>(true);

  readonly projectUpdated = output<ProjectDetail>();

  // General metadata (preserved cleanly alongside description)
  protected readonly name = signal('');
  protected readonly clientName = signal('');
  protected readonly city = signal('');
  protected readonly status = signal<ProjectStatus>('ACTIVE');

  // Block 1: FILE limit
  protected readonly fileLimitEnabled = signal(false);
  protected readonly fileMaxSizeMb = signal<number | string | null>(20);

  // Block 2: PHOTO limit
  protected readonly photoLimitEnabled = signal(false);
  protected readonly photoMaxSizeMb = signal<number | string | null>(5);

  // Block 3: Description
  protected readonly description = signal('');
  protected readonly savingDescription = signal(false);

  // Block 4: Project geographic location
  protected readonly projectLocationEnabled = signal(false);
  protected readonly projectLatitude = signal<number | null>(null);
  protected readonly projectLongitude = signal<number | null>(null);
  protected readonly projectAddress = signal('');
  protected readonly detectingLocation = signal(false);
  protected readonly locationError = signal<string | null>(null);

  // Block 5: Team location tracking
  protected readonly teamLocationTrackingEnabled = signal(false);
  protected readonly teamLocations = signal<readonly ProjectMemberLocation[]>([]);
  protected readonly loadingTeamLocations = signal(false);
  protected readonly teamLocationsError = signal<string | null>(null);

  protected readonly savingSettings = signal(false);
  protected readonly feedback = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly hasProjectCoords = computed(
    () => this.projectLatitude() !== null && this.projectLongitude() !== null,
  );

  private loadedTeamProjectId: string | null = null;

  constructor() {
    effect(() => {
      const current = this.project();
      untracked(() => {
        this.hydrateFromProject(current);
        if (
          current.settings?.teamLocationTrackingEnabled &&
          this.loadedTeamProjectId !== current.id
        ) {
          this.loadedTeamProjectId = current.id;
          this.loadTeamLocations(current.id);
        } else if (!current.settings?.teamLocationTrackingEnabled) {
          this.loadedTeamProjectId = null;
          this.teamLocations.set([]);
        }
      });
    });
  }

  private hydrateFromProject(current: ProjectDetail): void {
    const settings = current.settings ?? {
      ...DEFAULT_SETTINGS,
      projectLocationEnabled:
        current.location.latitude !== null && current.location.longitude !== null,
      projectLatitude: current.location.latitude,
      projectLongitude: current.location.longitude,
      projectAddress: current.location.address,
    };

    this.name.set(current.name);
    this.clientName.set(current.clientName);
    this.city.set(current.location.city);
    this.status.set(current.status);
    this.description.set(current.description);

    this.fileLimitEnabled.set(settings.fileLimitEnabled);
    this.fileMaxSizeMb.set(settings.fileMaxSizeMb ?? 20);
    this.photoLimitEnabled.set(settings.photoLimitEnabled);
    this.photoMaxSizeMb.set(settings.photoMaxSizeMb ?? 5);

    this.projectLocationEnabled.set(settings.projectLocationEnabled);
    this.projectLatitude.set(settings.projectLatitude);
    this.projectLongitude.set(settings.projectLongitude);
    this.projectAddress.set(settings.projectAddress || current.location.address);

    this.teamLocationTrackingEnabled.set(settings.teamLocationTrackingEnabled);
  }

  protected onFileLimitToggle(enabled: boolean): void {
    this.fileLimitEnabled.set(enabled);
    if (enabled) {
      const val = Number(this.fileMaxSizeMb());
      if (!Number.isFinite(val) || val <= 0) {
        this.fileMaxSizeMb.set(20);
      }
    }
    this.clearBanners();
  }

  protected onPhotoLimitToggle(enabled: boolean): void {
    this.photoLimitEnabled.set(enabled);
    if (enabled) {
      const val = Number(this.photoMaxSizeMb());
      if (!Number.isFinite(val) || val <= 0) {
        this.photoMaxSizeMb.set(5);
      }
    }
    this.clearBanners();
  }

  protected onProjectLocationToggle(enabled: boolean): void {
    this.projectLocationEnabled.set(enabled);
    this.locationError.set(null);
    this.clearBanners();
  }

  protected onTeamTrackingToggle(enabled: boolean): void {
    this.teamLocationTrackingEnabled.set(enabled);
    this.teamLocationsError.set(null);
    this.clearBanners();
    if (!enabled) {
      this.teamLocations.set([]);
    }
  }

  protected async detectCurrentLocation(): Promise<void> {
    if (!this.canEdit() || this.detectingLocation()) {
      return;
    }
    this.detectingLocation.set(true);
    this.locationError.set(null);
    try {
      const coords = await this.geolocationService.getCurrentPosition();
      this.projectLocationEnabled.set(true);
      this.projectLatitude.set(coords.latitude);
      this.projectLongitude.set(coords.longitude);
    } catch (error: unknown) {
      this.locationError.set(
        error instanceof GeolocationRequestError
          ? error.message
          : 'No se pudo obtener tu ubicación actual.',
      );
    } finally {
      this.detectingLocation.set(false);
    }
  }

  protected onMapCoordinatesChange(coords: {
    readonly latitude: number;
    readonly longitude: number;
  }): void {
    if (!this.canEdit()) {
      return;
    }
    this.projectLocationEnabled.set(true);
    this.projectLatitude.set(coords.latitude);
    this.projectLongitude.set(coords.longitude);
    this.locationError.set(null);
  }

  protected saveDescriptionOnly(): void {
    if (!this.canEdit() || this.savingDescription()) {
      return;
    }
    this.clearBanners();
    this.savingDescription.set(true);

    this.projectsService
      .updateProjectSettings(this.project().id, {
        description: this.description().trim(),
      })
      .pipe(finalize(() => this.savingDescription.set(false)))
      .subscribe({
        next: (updated) => {
          this.feedback.set('Descripción del proyecto actualizada.');
          this.projectUpdated.emit(updated);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible actualizar la descripción del proyecto.',
          );
        },
      });
  }

  protected saveAllSettings(): void {
    if (!this.canEdit() || this.savingSettings()) {
      return;
    }
    this.clearBanners();

    const fileEnabled = this.fileLimitEnabled();
    const parsedFileMb = this.parsePositiveMb(this.fileMaxSizeMb());
    if (fileEnabled && parsedFileMb === null) {
      this.errorMessage.set(
        'Ingresa un tamaño máximo válido mayor a 0 MB para archivos (FILE).',
      );
      return;
    }

    const photoEnabled = this.photoLimitEnabled();
    const parsedPhotoMb = this.parsePositiveMb(this.photoMaxSizeMb());
    if (photoEnabled && parsedPhotoMb === null) {
      this.errorMessage.set(
        'Ingresa un tamaño máximo válido mayor a 0 MB para fotos (PHOTO).',
      );
      return;
    }

    const locEnabled = this.projectLocationEnabled();
    const lat = this.projectLatitude();
    const lng = this.projectLongitude();
    if (locEnabled && (lat === null) !== (lng === null)) {
      this.errorMessage.set(
        'Debes indicar tanto latitud como longitud para la ubicación del proyecto.',
      );
      return;
    }

    this.savingSettings.set(true);
    this.projectsService
      .updateProjectSettings(this.project().id, {
        name: this.name().trim() || undefined,
        clientName: this.clientName().trim(),
        city: this.city().trim(),
        status: this.status(),
        description: this.description().trim(),
        fileLimitEnabled: fileEnabled,
        fileMaxSizeMb: fileEnabled ? parsedFileMb : null,
        photoLimitEnabled: photoEnabled,
        photoMaxSizeMb: photoEnabled ? parsedPhotoMb : null,
        projectLocationEnabled: locEnabled,
        projectLatitude: locEnabled ? lat : null,
        projectLongitude: locEnabled ? lng : null,
        projectAddress: this.projectAddress().trim(),
        teamLocationTrackingEnabled: this.teamLocationTrackingEnabled(),
      })
      .pipe(finalize(() => this.savingSettings.set(false)))
      .subscribe({
        next: (updated) => {
          this.feedback.set('Configuración del proyecto guardada correctamente.');
          this.projectUpdated.emit(updated);
          if (updated.settings?.teamLocationTrackingEnabled) {
            this.loadedTeamProjectId = updated.id;
            this.loadTeamLocations(updated.id);
          } else {
            this.loadedTeamProjectId = null;
            this.teamLocations.set([]);
          }
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible guardar la configuración del proyecto.',
          );
        },
      });
  }

  protected loadTeamLocations(projectId: string = this.project().id): void {
    this.loadingTeamLocations.set(true);
    this.teamLocationsError.set(null);

    this.projectsService
      .listTeamLocations(projectId)
      .pipe(finalize(() => this.loadingTeamLocations.set(false)))
      .subscribe({
        next: (locations) => {
          this.teamLocations.set(locations);
        },
        error: (error: unknown) => {
          this.teamLocationsError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible consultar las ubicaciones del equipo.',
          );
        },
      });
  }

  protected memberInitials(fullName: string): string {
    const parts = fullName
      .trim()
      .split(/\s+/)
      .filter((s) => s.length > 0);
    if (parts.length === 0) return 'FT';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }

  protected formatRecordedAt(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return date.toLocaleString('es-CO', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  }

  private parsePositiveMb(raw: number | string | null): number | null {
    if (raw === null || raw === undefined) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10240) {
      return null;
    }
    return parsed;
  }

  private clearBanners(): void {
    this.feedback.set(null);
    this.errorMessage.set(null);
  }
}
