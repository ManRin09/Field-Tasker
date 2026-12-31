import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { CreateCheckoutIntentDto } from '../../application/dto/create-checkout-intent.dto.js';

const ALLOWED_PLAN_CODES = ['lite', 'basico', 'basic', 'pro', 'pro-plus'] as const;

export class CreateCheckoutRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la empresa es obligatorio.' })
  @MaxLength(160)
  companyName: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre del administrador es obligatorio.' })
  @MaxLength(160)
  adminName: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Debe proporcionar un correo corporativo válido.' })
  @MaxLength(255)
  email: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El teléfono de contacto es obligatorio.' })
  @MaxLength(40)
  phone: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  country?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(160)
  location?: string;

  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @MaxLength(128)
  password: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.trim().toLowerCase().replace(/_/g, '-')
      : value,
  )
  @IsString()
  @IsIn(ALLOWED_PLAN_CODES, { message: 'El plan seleccionado no es válido.' })
  planCode: string;

  toApplicationDto(): CreateCheckoutIntentDto {
    return {
      companyName: this.companyName,
      adminName: this.adminName,
      email: this.email,
      phone: this.phone,
      city: this.city,
      country: this.country,
      location: this.location,
      password: this.password,
      planCode: this.planCode,
    };
  }
}
