import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  DEFAULT_STORAGE_SETTINGS,
  MAX_PER_FILE_LIMIT_MB,
  MIN_PER_FILE_LIMIT_MB,
} from '../../domain/constants/storage-policy.constants.js';
import type {
  StoragePolicySettings,
  StorageSettingsOverview,
  UpdateStorageSettingsInput,
} from '../../domain/entities/storage-settings.entity.js';
import { InvalidStorageSettingsError } from '../../domain/errors/storage-domain.errors.js';

@Injectable()
export class StorageSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(tenantId: string): Promise<StoragePolicySettings> {
    const row =
      typeof this.prisma.tenantStorageSettings?.findUnique === 'function'
        ? await this.prisma.tenantStorageSettings.findUnique({
            where: { tenantId },
            select: {
              perFileLimitEnabled: true,
              perFileMaxSizeMb: true,
            },
          })
        : null;

    if (!row) {
      return { ...DEFAULT_STORAGE_SETTINGS };
    }

    return {
      perFileLimitEnabled: row.perFileLimitEnabled,
      perFileMaxSizeMb: row.perFileMaxSizeMb,
    };
  }

  async getOverview(tenantId: string): Promise<StorageSettingsOverview> {
    const [settings, tenant] = await Promise.all([
      this.getSettings(tenantId),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: {
          storageUsedBytes: true,
          storageLimitBytes: true,
        },
      }),
    ]);

    const usedBytes = Number(tenant?.storageUsedBytes ?? BigInt(0));
    const limitBytes = Number(tenant?.storageLimitBytes ?? BigInt(0));
    const storageAvailableBytes =
      limitBytes > 0 ? Math.max(0, limitBytes - usedBytes) : 0;

    return {
      settings,
      usage: {
        storageUsedBytes: usedBytes,
        storageLimitBytes: limitBytes,
        storageAvailableBytes,
        storageDriver: 'local',
      },
    };
  }

  async updateSettings(
    tenantId: string,
    input: UpdateStorageSettingsInput,
  ): Promise<StorageSettingsOverview> {
    const current = await this.getSettings(tenantId);

    const perFileLimitEnabled =
      input.perFileLimitEnabled ?? current.perFileLimitEnabled;
    const perFileMaxSizeMb =
      input.perFileMaxSizeMb !== undefined
        ? input.perFileMaxSizeMb
        : current.perFileMaxSizeMb;

    if (perFileLimitEnabled) {
      if (
        perFileMaxSizeMb === null ||
        !Number.isInteger(perFileMaxSizeMb) ||
        perFileMaxSizeMb < MIN_PER_FILE_LIMIT_MB ||
        perFileMaxSizeMb > MAX_PER_FILE_LIMIT_MB
      ) {
        throw new InvalidStorageSettingsError(
          `Cuando el límite por archivo está activo, perFileMaxSizeMb debe ser un entero entre ${MIN_PER_FILE_LIMIT_MB} y ${MAX_PER_FILE_LIMIT_MB} MB.`,
        );
      }
    } else if (
      perFileMaxSizeMb !== null &&
      (!Number.isInteger(perFileMaxSizeMb) ||
        perFileMaxSizeMb < MIN_PER_FILE_LIMIT_MB ||
        perFileMaxSizeMb > MAX_PER_FILE_LIMIT_MB)
    ) {
      throw new InvalidStorageSettingsError(
        `perFileMaxSizeMb debe ser un entero entre ${MIN_PER_FILE_LIMIT_MB} y ${MAX_PER_FILE_LIMIT_MB} MB o null.`,
      );
    }

    await this.prisma.tenantStorageSettings.upsert({
      where: { tenantId },
      create: {
        tenantId,
        perFileLimitEnabled,
        perFileMaxSizeMb,
      },
      update: {
        perFileLimitEnabled,
        perFileMaxSizeMb,
      },
    });

    return this.getOverview(tenantId);
  }
}
