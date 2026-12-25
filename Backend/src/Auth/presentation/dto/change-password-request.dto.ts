import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import type { ChangePasswordInputDto } from '../../application/dto/auth.dto.js';

export class ChangePasswordRequestDto {
  @IsString()
  @IsNotEmpty({ message: 'La contraseña actual es obligatoria.' })
  @MaxLength(128)
  currentPassword: string;

  @IsString()
  @MinLength(8, {
    message: 'La nueva contraseña debe tener al menos 8 caracteres.',
  })
  @MaxLength(128)
  newPassword: string;

  toApplicationDto(): ChangePasswordInputDto {
    return {
      currentPassword: this.currentPassword,
      newPassword: this.newPassword,
    };
  }
}
