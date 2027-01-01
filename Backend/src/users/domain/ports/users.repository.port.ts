import type {
  DomainUserRole,
  UserAssignedProject,
  UserEntity,
} from '../entities/user.entity.js';

export const USERS_REPOSITORY_PORT = Symbol('USERS_REPOSITORY_PORT');

export interface CreateUserPersistenceInput {
  readonly tenantId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly passwordHash: string;
  readonly role: DomainUserRole;
  readonly isActive: boolean;
}

export interface ListUsersFilters {
  readonly tenantId: string;
  readonly page: number;
  readonly limit: number;
  readonly role?: DomainUserRole;
  readonly isActive?: boolean;
  readonly projectId?: string;
}

export interface ListUsersResult {
  readonly items: readonly UserEntity[];
  readonly total: number;
  readonly projects?: readonly UserAssignedProject[];
}

export interface UpdateUserPersistenceInput {
  readonly fullName?: string;
  readonly phone?: string;
  readonly role?: DomainUserRole;
  readonly isActive?: boolean;
  readonly passwordHash?: string;
}

export interface UsersRepositoryPort {
  existsByEmail(email: string): Promise<boolean>;
  create(input: CreateUserPersistenceInput): Promise<UserEntity>;
  findManyByTenant(filters: ListUsersFilters): Promise<ListUsersResult>;
  findByIdInTenant(id: string, tenantId: string): Promise<UserEntity | null>;
  updateInTenant(
    id: string,
    tenantId: string,
    data: UpdateUserPersistenceInput,
  ): Promise<UserEntity | null>;
  deactivateInTenant(id: string, tenantId: string): Promise<UserEntity | null>;
}
