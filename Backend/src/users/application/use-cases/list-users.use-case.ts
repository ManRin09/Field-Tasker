import type { AuthenticatedActor } from '../../domain/entities/user.entity.js';
import { ForbiddenUserActionError } from '../../domain/errors/user-domain.errors.js';
import type { UsersRepositoryPort } from '../../domain/ports/users.repository.port.js';
import type {
  ListUsersDto,
  PaginatedUsersResponseDto,
} from '../dto/user.dto.js';
import { UserMapper } from '../mappers/user.mapper.js';

export class ListUsersUseCase {
  constructor(private readonly usersRepository: UsersRepositoryPort) {}

  async execute(
    actor: AuthenticatedActor,
    query: ListUsersDto,
  ): Promise<PaginatedUsersResponseDto> {
    if (!actor.tenantId || actor.role !== 'ADMIN') {
      throw new ForbiddenUserActionError(
        'Solo un administrador de la organización puede listar usuarios.',
      );
    }

    const page = Math.max(1, query.page);
    const limit = Math.min(100, Math.max(1, query.limit));

    const result = await this.usersRepository.findManyByTenant({
      tenantId: actor.tenantId,
      page,
      limit,
      role: query.role,
      isActive: query.isActive,
      projectId: query.projectId?.trim() || undefined,
    });

    return {
      items: result.items.map((user) => UserMapper.toResponse(user)),
      total: result.total,
      page,
      limit,
      totalPages: result.total === 0 ? 0 : Math.ceil(result.total / limit),
      projects: result.projects ?? [],
    };
  }
}
