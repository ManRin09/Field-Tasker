import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  MAX_PER_FILE_LIMIT_MB,
  MIN_PER_FILE_LIMIT_MB,
} from '../../domain/constants/storage-policy.constants.js';
import type { UpdateStorageSettingsInput } from '../../domain/entities/storage-settings.entity.js';

export class UpdateStorageSettingsRequestDto {
  @IsOptional()
  @IsBoolean({ message: 'perFileLimitEnabled debe ser booleano.' })
  perFileLimitEnabled?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === null ? null : Number(value),
  )
  @IsInt({ message: 'perFileMaxSizeMb debe ser un número entero.' })
  @Min(MIN_PER_FILE_LIMIT_MB, {
    message: `perFileMaxSizeMb debe ser al menos ${MIN_PER_FILE_LIMIT_MB} MB.`,
  })
  @Max(MAX_PER_FILE_LIMIT_MB, {
    message: `perFileMaxSizeMb no puede superar ${MAX_PER_FILE_LIMIT_MB} MB.`,
  })
  perFileMaxSizeMb?: number | null;

  toApplicationDto(): UpdateStorageSettingsInput {
    return {
      ...(this.perFileLimitEnabled !== undefined
        ? { perFileLimitEnabled: this.perFileLimitEnabled }
        : {}),
      ...(this.perFileMaxSizeMb !== undefined
        ? { perFileMaxSizeMb: this.perFileMaxSizeMb }
        : {}),
    };
  }
}
