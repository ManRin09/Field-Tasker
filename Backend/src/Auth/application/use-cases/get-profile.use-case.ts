import type { AuthenticatedAuthActor } from '../../domain/entities/auth-user.entity.js';
import {
  AccountInactiveError,
  AuthUserNotFoundError,
  TenantInactiveError,
} from '../../domain/errors/auth-domain.errors.js';
import type { AuthRepositoryPort } from '../../domain/ports/auth-repository.port.js';
import type { AuthProfileResponseDto } from '../dto/auth.dto.js';
import { AuthUserMapper } from '../mappers/auth-user.mapper.js';

export class GetProfileUseCase {
  constructor(private readonly authRepository: AuthRepositoryPort) {}

  async execute(
    actor: AuthenticatedAuthActor,
  ): Promise<AuthProfileResponseDto> {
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

    if (!user.tenant.isActive) {
      throw new TenantInactiveError();
    }

    return AuthUserMapper.toProfile(user);
  }
}
