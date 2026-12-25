import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { UpdateUserDto } from '../../application/dto/user.dto.js';
import {
  type DomainUserRole,
  USER_ROLES,
} from '../../domain/entities/user.entity.js';

export class UpdateUserRequestDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre completo no puede estar vacío.' })
  @MaxLength(160)
  fullName?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El número de teléfono no puede estar vacío.' })
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(USER_ROLES, { message: 'El rol debe ser ADMIN, SUPERVISOR o TECH.' })
  role?: DomainUserRole;

  @IsOptional()
  @IsBoolean({ message: 'isActive debe ser un valor booleano.' })
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @MaxLength(128)
  password?: string;

  toApplicationDto(): UpdateUserDto {
    return {
      fullName: this.fullName,
      phone: this.phone,
      role: this.role,
      isActive: this.isActive,
      password: this.password,
    };
  }
}
