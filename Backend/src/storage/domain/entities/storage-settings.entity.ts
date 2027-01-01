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

export interface UpdateStorageSettingsInput {
  readonly perFileLimitEnabled?: boolean;
  readonly perFileMaxSizeMb?: number | null;
}

export interface IncomingUploadFile {
  readonly fieldname?: string;
  readonly originalName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly tempFilePath?: string;
  readonly buffer?: Buffer;
}

export interface ProcessedUploadFile {
  readonly tempFilePath?: string;
  readonly buffer?: Buffer;
  readonly originalName: string;
  readonly mimeType: string;
  readonly originalSizeBytes: number;
  readonly storedSizeBytes: number;
  readonly savedBytes: number;
  readonly isCompressed: boolean;
  readonly compressionEncoding: 'webp' | null;
  readonly cleanupPaths: readonly string[];
}
