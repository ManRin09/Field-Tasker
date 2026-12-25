import type { AuthenticatedAuthActor } from '../../domain/entities/auth-user.entity.js';
import {
  AccountInactiveError,
  AuthUserNotFoundError,
  InvalidCurrentPasswordError,
  PasswordReuseNotAllowedError,
} from '../../domain/errors/auth-domain.errors.js';
import type { AuthRepositoryPort } from '../../domain/ports/auth-repository.port.js';
import type { AuthPasswordHasherPort } from '../../domain/ports/password-hasher.port.js';
import type {
  ChangePasswordInputDto,
  ChangePasswordResponseDto,
} from '../dto/auth.dto.js';

export class ChangePasswordUseCase {
  constructor(
    private readonly authRepository: AuthRepositoryPort,
    private readonly passwordHasher: AuthPasswordHasherPort,
  ) {}

  async execute(
    actor: AuthenticatedAuthActor,
    input: ChangePasswordInputDto,
  ): Promise<ChangePasswordResponseDto> {
    const user = await this.authRepository.findByIdInTenantWithTenant(
      actor.userId,
      actor.tenantId,
    );

    if (!user) {
      throw new AuthUserNotFoundError();
    }

    if (!user.isActive) {
      throw new AccountInactiveError();
    }

    const currentPasswordValid = await this.passwordHasher.compare(
      input.currentPassword,
      user.passwordHash,
    );
    if (!currentPasswordValid) {
      throw new InvalidCurrentPasswordError();
    }

    const isSamePassword =
      input.newPassword === input.currentPassword ||
      (await this.passwordHasher.compare(input.newPassword, user.passwordHash));
    if (isSamePassword) {
      throw new PasswordReuseNotAllowedError();
    }

    const newPasswordHash = await this.passwordHasher.hash(input.newPassword);
    const updatedAt = await this.authRepository.updatePasswordHashInTenant(
      actor.userId,
      actor.tenantId,
      newPasswordHash,
    );

    if (!updatedAt) {
      throw new AuthUserNotFoundError();
    }

    return {
      updated: true,
      updatedAt: updatedAt.toISOString(),
    };
  }
}
