import type { AuthenticatedActor } from '../../domain/entities/user.entity.js';
import {
  ForbiddenUserActionError,
  InvalidUserUpdateError,
  SelfDeletionNotAllowedError,
  UserNotFoundError,
} from '../../domain/errors/user-domain.errors.js';
import type { PasswordHasherPort } from '../../domain/ports/password-hasher.port.js';
import type {
  UpdateUserPersistenceInput,
  UsersRepositoryPort,
} from '../../domain/ports/users.repository.port.js';
import type { UpdateUserDto, UserResponseDto } from '../dto/user.dto.js';
import { UserMapper } from '../mappers/user.mapper.js';

export class UpdateUserUseCase {
  constructor(
    private readonly usersRepository: UsersRepositoryPort,
    private readonly passwordHasher: PasswordHasherPort,
  ) {}

  async execute(
    actor: AuthenticatedActor,
    userId: string,
    input: UpdateUserDto,
  ): Promise<UserResponseDto> {
    if (!actor.tenantId || actor.role !== 'ADMIN') {
      throw new ForbiddenUserActionError(
        'Solo un administrador de la organización puede actualizar usuarios.',
      );
    }

    const normalizedUserId = userId.trim();
    const existing = await this.usersRepository.findByIdInTenant(
      normalizedUserId,
      actor.tenantId,
    );
    if (!existing) {
      throw new UserNotFoundError(normalizedUserId);
    }

    const isSelf = existing.id === actor.userId;
    if (isSelf && input.isActive === false) {
      throw new SelfDeletionNotAllowedError();
    }
    if (isSelf && input.role !== undefined && input.role !== actor.role) {
      throw new ForbiddenUserActionError(
        'No puedes cambiar tu propio rol de administrador.',
      );
    }

    const hasUpdates =
      input.fullName !== undefined ||
      input.phone !== undefined ||
      input.role !== undefined ||
      input.isActive !== undefined ||
      input.password !== undefined;

    if (!hasUpdates) {
      throw new InvalidUserUpdateError(
        'Debes enviar al menos un campo para actualizar.',
      );
    }

    const passwordHash =
      input.password !== undefined
        ? await this.passwordHasher.hash(input.password)
        : undefined;

    const updateData: UpdateUserPersistenceInput = {
      ...(input.fullName !== undefined
        ? { fullName: input.fullName.trim() }
        : {}),
      ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
      ...(input.role !== undefined ? { role: input.role } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(passwordHash !== undefined ? { passwordHash } : {}),
    };

    const updated = await this.usersRepository.updateInTenant(
      normalizedUserId,
      actor.tenantId,
      updateData,
    );

    if (!updated) {
      throw new UserNotFoundError(normalizedUserId);
    }

    return UserMapper.toResponse(updated);
  }
}
