export type StorageDiskType = 'local';

export interface StoragePolicySettings {
  readonly perFileLimitEnabled: boolean;
  readonly perFileMaxSizeMb: number | null;
}

export interface StorageUsageMetrics {
  readonly storageUsedBytes: number;
  readonly storageLimitBytes: number;
  readonly storageAvailableBytes: number;
  readonly storageDriver: StorageDiskType;
}

export interface StorageSettingsOverview {
  readonly settings: StoragePolicySettings;
  readonly usage: StorageUsageMetrics;
}

export interface UpdateStorageSettingsPayload {
  readonly perFileLimitEnabled?: boolean;
  readonly perFileMaxSizeMb?: number | null;
}

export const DEFAULT_STORAGE_POLICY_SETTINGS: StoragePolicySettings = {
  perFileLimitEnabled: false,
  perFileMaxSizeMb: null,
};
