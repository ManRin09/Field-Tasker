import * as path from 'node:path';
import { Injectable } from '@nestjs/common';
import {
  getUploadSafetyMaxBytes,
  getUploadSafetyMaxMb,
  PHOTO_ALLOWED_EXTENSIONS,
  PHOTO_ALLOWED_MIME_TYPES,
} from '../../domain/constants/storage-policy.constants.js';
import type { StoragePolicySettings } from '../../domain/entities/storage-settings.entity.js';
import {
  PerFileSizeLimitExceededError,
  PhotoFormatNotAllowedError,
  TechnicalUploadSafetyLimitError,
  TenantStorageQuotaExceededError,
} from '../../domain/errors/storage-domain.errors.js';

export type UploadValidationKind = 'PHOTO' | 'FILE' | 'ACTA';

@Injectable()
export class UploadPolicyValidatorService {
  assertFileAllowed(
    file: {
      readonly originalName: string;
      readonly mimeType: string;
      readonly sizeBytes: number;
    },
    kind: UploadValidationKind,
    settings: StoragePolicySettings,
    safetyMaxBytes: number = getUploadSafetyMaxBytes(),
  ): void {
    const safetyMaxMb = Math.max(
      1,
      Math.round((safetyMaxBytes / (1024 * 1024)) * 10) / 10,
    );

    if (file.sizeBytes <= 0) {
      throw new TechnicalUploadSafetyLimitError(
        file.originalName,
        safetyMaxMb || getUploadSafetyMaxMb(),
      );
    }

    if (file.sizeBytes > safetyMaxBytes) {
      throw new TechnicalUploadSafetyLimitError(file.originalName, safetyMaxMb);
    }

    if (kind === 'PHOTO') {
      const normalizedMime = file.mimeType.trim().toLowerCase();
      const ext = path.extname(file.originalName).trim().toLowerCase();
      if (
        !PHOTO_ALLOWED_MIME_TYPES.has(normalizedMime) ||
        !PHOTO_ALLOWED_EXTENSIONS.has(ext)
      ) {
        throw new PhotoFormatNotAllowedError(file.originalName, file.mimeType);
      }
    }

    if (
      settings.perFileLimitEnabled &&
      settings.perFileMaxSizeMb !== null &&
      settings.perFileMaxSizeMb > 0
    ) {
      const maxBytes = settings.perFileMaxSizeMb * 1024 * 1024;
      if (file.sizeBytes > maxBytes) {
        throw new PerFileSizeLimitExceededError(
          file.originalName,
          settings.perFileMaxSizeMb,
        );
      }
    }
  }

  assertTenantHasSpace(
    storageUsedBytes: bigint,
    storageLimitBytes: bigint,
    additionalStoredBytes: number,
  ): void {
    if (
      storageLimitBytes > BigInt(0) &&
      storageUsedBytes + BigInt(Math.max(0, additionalStoredBytes)) >
        storageLimitBytes
    ) {
      throw new TenantStorageQuotaExceededError();
    }
  }
}
