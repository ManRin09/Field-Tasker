import type { AuthenticatedActor } from '../../domain/entities/user.entity.js';
import {
  ForbiddenUserActionError,
  SelfDeletionNotAllowedError,
  UserNotFoundError,
} from '../../domain/errors/user-domain.errors.js';
import type { UsersRepositoryPort } from '../../domain/ports/users.repository.port.js';
import type { UserResponseDto } from '../dto/user.dto.js';
import { UserMapper } from '../mappers/user.mapper.js';

export class DeleteUserUseCase {
  constructor(private readonly usersRepository: UsersRepositoryPort) {}

  async execute(
    actor: AuthenticatedActor,
    userId: string,
  ): Promise<UserResponseDto> {
    if (!actor.tenantId || actor.role !== 'ADMIN') {
      throw new ForbiddenUserActionError(
        'Solo un administrador de la organización puede desactivar usuarios.',
      );
    }

    const normalizedUserId = userId.trim();
    if (normalizedUserId === actor.userId) {
      throw new SelfDeletionNotAllowedError();
    }

    const existing = await this.usersRepository.findByIdInTenant(
      normalizedUserId,
      actor.tenantId,
    );
    if (!existing) {
      throw new UserNotFoundError(normalizedUserId);
    }

    const deactivated = await this.usersRepository.deactivateInTenant(
      normalizedUserId,
      actor.tenantId,
    );

    if (!deactivated) {
      throw new UserNotFoundError(normalizedUserId);
    }

    return UserMapper.toResponse(deactivated);
  }
}
