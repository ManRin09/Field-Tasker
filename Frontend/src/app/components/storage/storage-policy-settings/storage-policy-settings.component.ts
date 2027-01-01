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
import { formatStorageBytes } from '../../../models/billing-subscription.model';
import {
  DEFAULT_STORAGE_POLICY_SETTINGS,
  type StoragePolicySettings,
  type StorageSettingsOverview,
} from '../../../models/storage-settings.model';
import { StorageSettingsService } from '../../../services/storage-settings.service';

@Component({
  selector: 'app-storage-policy-settings',
  templateUrl: './storage-policy-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class StoragePolicySettingsComponent {
  private readonly storageSettingsService = inject(StorageSettingsService);

  readonly initialSettings = input<StoragePolicySettings | undefined>(undefined);
  readonly storageUsedBytes = input<number>(0);
  readonly storageLimitBytes = input<number>(0);

  readonly settingsUpdated = output<StorageSettingsOverview>();

  protected readonly perFileLimitEnabled = signal(false);
  protected readonly perFileMaxSizeMb = signal<number | string | null>(50);

  protected readonly saving = signal(false);
  protected readonly feedback = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly storageAvailableBytes = computed(() => {
    const limit = this.storageLimitBytes();
    const used = this.storageUsedBytes();
    return limit > 0 ? Math.max(0, limit - used) : 0;
  });

  protected readonly formatStorageBytes = formatStorageBytes;

  constructor() {
    effect(() => {
      const cfg = this.initialSettings() ?? DEFAULT_STORAGE_POLICY_SETTINGS;
      untracked(() => {
        this.perFileLimitEnabled.set(cfg.perFileLimitEnabled);
        this.perFileMaxSizeMb.set(cfg.perFileMaxSizeMb ?? 50);
      });
    });
  }

  protected onPerFileLimitToggle(enabled: boolean): void {
    this.perFileLimitEnabled.set(enabled);
    if (enabled) {
      const current = Number(this.perFileMaxSizeMb());
      if (!Number.isFinite(current) || current < 1) {
        this.perFileMaxSizeMb.set(50);
      }
    }
    this.clearBanners();
  }

  protected saveSettings(): void {
    if (this.saving()) {
      return;
    }

    this.clearBanners();

    const limitEnabled = this.perFileLimitEnabled();
    const rawMb = this.perFileMaxSizeMb();
    const trimmed = rawMb === null || rawMb === undefined ? '' : String(rawMb).trim();
    const numericMb = trimmed === '' ? NaN : Number(trimmed);
    const parsedMb =
      trimmed === ''
        ? null
        : Number.isInteger(numericMb)
          ? numericMb
          : NaN;

    if (limitEnabled) {
      if (parsedMb === null || !Number.isFinite(parsedMb) || parsedMb < 1 || parsedMb > 10240) {
        this.errorMessage.set('Ingresa un límite entero válido entre 1 y 10240 MB.');
        return;
      }
    }

    this.saving.set(true);
    this.storageSettingsService
      .updateSettings({
        perFileLimitEnabled: limitEnabled,
        perFileMaxSizeMb: limitEnabled ? parsedMb : null,
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (overview) => {
          this.perFileLimitEnabled.set(overview.settings.perFileLimitEnabled);
          this.perFileMaxSizeMb.set(overview.settings.perFileMaxSizeMb ?? 50);
          this.feedback.set('Límite por archivo actualizado.');
          this.settingsUpdated.emit(overview);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudo guardar la configuración de almacenamiento.',
          );
        },
      });
  }

  private clearBanners(): void {
    this.feedback.set(null);
    this.errorMessage.set(null);
  }
}
