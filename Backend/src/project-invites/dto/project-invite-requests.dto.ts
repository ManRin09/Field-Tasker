import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { normalizeUserRole } from '../../core/utils/role-normalizer.util.js';

export type InviteAssignedRole = 'TECH' | 'SUPERVISOR';
export type InviteFilterStatus = 'all' | 'active' | 'revoked' | 'expired';

export class CreateProjectInviteDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    const normalized = normalizeUserRole(value);
    return normalized ?? value;
  })
  @IsIn(['TECH', 'SUPERVISOR'], {
    message:
      'El rol asignado en una invitación debe ser TECH (Técnico) o SUPERVISOR.',
  })
  roleAssigned?: InviteAssignedRole;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'expiresInHours debe ser un número entero.' })
  @Min(1, { message: 'La expiración mínima es de 1 hora.' })
  @Max(2160, { message: 'La expiración máxima es de 2160 horas (90 días).' })
  expiresInHours?: number;

  @IsOptional()
  @IsISO8601(
    {},
    { message: 'expiresAt debe ser una fecha válida en formato ISO 8601.' },
  )
  expiresAt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'maxUses debe ser un número entero.' })
  @Min(1, { message: 'maxUses debe ser al menos 1.' })
  @Max(500, { message: 'maxUses no puede superar 500 usos.' })
  maxUses?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @MaxLength(10, { message: 'El prefijo no puede superar 10 caracteres.' })
  prefix?: string;

  @IsOptional()
  @IsBoolean({ message: 'includeQr debe ser un valor booleano.' })
  includeQr?: boolean;
}

export class ListProjectInvitesQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsIn(['all', 'active', 'revoked', 'expired'], {
    message: 'El filtro status debe ser all, active, revoked o expired.',
  })
  status?: InviteFilterStatus;
}

export class RedeemProjectInviteDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El código de invitación es obligatorio.' })
  @MaxLength(300)
  code: string;
}

export class PreviewProjectInviteQueryDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El código de invitación es obligatorio.' })
  @MaxLength(300)
  code: string;
}

export class GetInviteStatusQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @MaxLength(300)
  code?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @MaxLength(64)
  projectId?: string;
}

export class GetInviteQrQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsIn(['png', 'json'], {
    message: 'El formato de QR debe ser png o json.',
  })
  format?: 'png' | 'json';
}
