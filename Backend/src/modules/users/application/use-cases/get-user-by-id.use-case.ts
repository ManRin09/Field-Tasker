import type { AuthenticatedActor } from '../../domain/entities/user.entity.js';
import {
  ForbiddenUserActionError,
  UserNotFoundError,
} from '../../domain/errors/user-domain.errors.js';
import type { UsersRepositoryPort } from '../../domain/ports/users.repository.port.js';
import type { UserResponseDto } from '../dto/user.dto.js';
import { UserMapper } from '../mappers/user.mapper.js';

export class GetUserByIdUseCase {
  constructor(private readonly usersRepository: UsersRepositoryPort) {}

  async execute(
    actor: AuthenticatedActor,
    userId: string,
  ): Promise<UserResponseDto> {
    if (!actor.tenantId || actor.role !== 'ADMIN') {
      throw new ForbiddenUserActionError(
        'Solo un administrador de la organización puede consultar usuarios.',
      );
    }

    const user = await this.usersRepository.findByIdInTenant(
      userId.trim(),
      actor.tenantId,
    );
    if (!user) {
      throw new UserNotFoundError(userId);
    }

    return UserMapper.toResponse(user);
  }
}
