import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { CreateUserDto } from '../../application/dto/user.dto.js';
import {
  type DomainUserRole,
  USER_ROLES,
} from '../../domain/entities/user.entity.js';

export class CreateUserRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre completo es obligatorio.' })
  @MaxLength(160)
  fullName: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Debe proporcionar un correo electrónico válido.' })
  @MaxLength(255)
  email: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El número de teléfono es obligatorio.' })
  @MaxLength(40)
  phone: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @MaxLength(128)
  password: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(USER_ROLES, { message: 'El rol debe ser ADMIN, SUPERVISOR o TECH.' })
  role: DomainUserRole;

  @IsOptional()
  @IsBoolean({ message: 'isActive debe ser un valor booleano.' })
  isActive?: boolean;

  toApplicationDto(): CreateUserDto {
    return {
      fullName: this.fullName,
      email: this.email,
      phone: this.phone,
      password: this.password,
      role: this.role,
      isActive: this.isActive,
    };
  }
}
