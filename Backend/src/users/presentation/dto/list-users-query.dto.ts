import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { ListUsersDto } from '../../application/dto/user.dto.js';
import {
  type DomainUserRole,
  USER_ROLES,
} from '../../domain/entities/user.entity.js';

export class ListUsersQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'page debe ser un número entero.' })
  @Min(1, { message: 'page debe ser mayor o igual a 1.' })
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un número entero.' })
  @Min(1, { message: 'limit debe ser mayor o igual a 1.' })
  @Max(100, { message: 'limit no puede exceder 100.' })
  limit?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(USER_ROLES, { message: 'role debe ser ADMIN, SUPERVISOR o TECH.' })
  role?: DomainUserRole;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  })
  @IsBoolean({ message: 'isActive debe ser true o false.' })
  isActive?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'projectId debe ser una cadena de texto.' })
  @MaxLength(100, { message: 'projectId no puede exceder 100 caracteres.' })
  projectId?: string;

  toApplicationDto(): ListUsersDto {
    return {
      page: this.page ?? 1,
      limit: this.limit ?? 20,
      role: this.role,
      isActive: this.isActive,
      projectId: this.projectId || undefined,
    };
  }
}
