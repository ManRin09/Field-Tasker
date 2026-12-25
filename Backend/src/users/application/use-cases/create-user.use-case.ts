import type { AuthenticatedActor } from '../../domain/entities/user.entity.js';
import {
  ForbiddenUserActionError,
  UserEmailAlreadyExistsError,
} from '../../domain/errors/user-domain.errors.js';
import type { PasswordHasherPort } from '../../domain/ports/password-hasher.port.js';
import type { UsersRepositoryPort } from '../../domain/ports/users.repository.port.js';
import type { CreateUserDto, UserResponseDto } from '../dto/user.dto.js';
import { UserMapper } from '../mappers/user.mapper.js';

export class CreateUserUseCase {
  constructor(
    private readonly usersRepository: UsersRepositoryPort,
    private readonly passwordHasher: PasswordHasherPort,
  ) {}

  async execute(
    actor: AuthenticatedActor,
    input: CreateUserDto,
  ): Promise<UserResponseDto> {
    if (!actor.tenantId || actor.role !== 'ADMIN') {
      throw new ForbiddenUserActionError(
        'Solo un administrador de la organización puede crear usuarios.',
      );
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const emailExists =
      await this.usersRepository.existsByEmail(normalizedEmail);
    if (emailExists) {
      throw new UserEmailAlreadyExistsError(normalizedEmail);
    }

    const passwordHash = await this.passwordHasher.hash(input.password);
    const createdUser = await this.usersRepository.create({
      tenantId: actor.tenantId,
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      phone: input.phone.trim(),
      passwordHash,
      role: input.role,
      isActive: input.isActive ?? true,
    });

    return UserMapper.toResponse(createdUser);
  }
}
