import { describe, expect, it, vi } from 'vitest';
import { CreateUserUseCase } from '../application/use-cases/create-user.use-case.js';
import { DeleteUserUseCase } from '../application/use-cases/delete-user.use-case.js';
import { GetUserByIdUseCase } from '../application/use-cases/get-user-by-id.use-case.js';
import { ListUsersUseCase } from '../application/use-cases/list-users.use-case.js';
import { UpdateUserUseCase } from '../application/use-cases/update-user.use-case.js';
import {
  type AuthenticatedActor,
  type DomainUserRole,
  UserEntity,
} from '../domain/entities/user.entity.js';
import {
  ForbiddenUserActionError,
  InvalidUserUpdateError,
  SelfDeletionNotAllowedError,
  UserEmailAlreadyExistsError,
  UserNotFoundError,
} from '../domain/errors/user-domain.errors.js';
import type { PasswordHasherPort } from '../domain/ports/password-hasher.port.js';
import type {
  CreateUserPersistenceInput,
  ListUsersFilters,
  UpdateUserPersistenceInput,
  UsersRepositoryPort,
} from '../domain/ports/users.repository.port.js';

interface StoredUser {
  id: string;
  tenantId: string;
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: DomainUserRole;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

class InMemoryUsersRepository implements UsersRepositoryPort {
  public readonly records: StoredUser[] = [];
  private seq = 1;

  async existsByEmail(email: string): Promise<boolean> {
    return this.records.some((u) => u.email === email.trim().toLowerCase());
  }

  async create(input: CreateUserPersistenceInput): Promise<UserEntity> {
    const now = new Date('2026-12-25T12:00:00.000Z');
    const record: StoredUser = {
      id: `user-${this.seq++}`,
      ...input,
      createdAt: now,
      updatedAt: now,
    };
    this.records.push(record);
    return this.toEntity(record);
  }

  async findManyByTenant(filters: ListUsersFilters) {
    const filtered = this.records.filter(
      (u) =>
        u.tenantId === filters.tenantId &&
        (filters.role === undefined || u.role === filters.role) &&
        (filters.isActive === undefined || u.isActive === filters.isActive),
    );
    const skip = (filters.page - 1) * filters.limit;
    return {
      items: filtered
        .slice(skip, skip + filters.limit)
        .map((u) => this.toEntity(u)),
      total: filtered.length,
    };
  }

  async findByIdInTenant(
    id: string,
    tenantId: string,
  ): Promise<UserEntity | null> {
    const found = this.records.find(
      (u) => u.id === id && u.tenantId === tenantId,
    );
    return found ? this.toEntity(found) : null;
  }

  async updateInTenant(
    id: string,
    tenantId: string,
    data: UpdateUserPersistenceInput,
  ): Promise<UserEntity | null> {
    const found = this.records.find(
      (u) => u.id === id && u.tenantId === tenantId,
    );
    if (!found) {
      return null;
    }
    if (data.fullName !== undefined) found.fullName = data.fullName;
    if (data.phone !== undefined) found.phone = data.phone;
    if (data.role !== undefined) found.role = data.role;
    if (data.isActive !== undefined) found.isActive = data.isActive;
    if (data.passwordHash !== undefined) found.passwordHash = data.passwordHash;
    found.updatedAt = new Date('2026-12-25T13:00:00.000Z');
    return this.toEntity(found);
  }

  async deactivateInTenant(
    id: string,
    tenantId: string,
  ): Promise<UserEntity | null> {
    return this.updateInTenant(id, tenantId, { isActive: false });
  }

  private toEntity(record: StoredUser): UserEntity {
    return UserEntity.rehydrate({
      id: record.id,
      tenantId: record.tenantId,
      fullName: record.fullName,
      email: record.email,
      phone: record.phone,
      role: record.role,
      isActive: record.isActive,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  }
}

const adminTenantA: AuthenticatedActor = {
  userId: 'admin-a',
  tenantId: 'tenant-a',
  role: 'ADMIN',
  email: 'admin@a.com',
};

const adminTenantB: AuthenticatedActor = {
  userId: 'admin-b',
  tenantId: 'tenant-b',
  role: 'ADMIN',
  email: 'admin@b.com',
};

const techTenantA: AuthenticatedActor = {
  userId: 'tech-a',
  tenantId: 'tenant-a',
  role: 'TECH',
  email: 'tech@a.com',
};

describe('Users CRUD use cases', () => {
  it('creates user scoped to actor tenant, hashes password, and never returns passwordHash', async () => {
    const repo = new InMemoryUsersRepository();
    const hashFn = vi.fn(async (plain: string) => `hashed:${plain}`);
    const hasher: PasswordHasherPort = {
      hash: hashFn,
    };
    const createUser = new CreateUserUseCase(repo, hasher);

    const created = await createUser.execute(adminTenantA, {
      fullName: '  Ana Gómez  ',
      email: 'ANA@EMPRESA.COM',
      phone: '+57 300 000 1111',
      password: 'Password123!',
      role: 'TECH',
    });

    expect(hashFn).toHaveBeenCalledWith('Password123!');
    expect(created.tenantId).toBe('tenant-a');
    expect(created.email).toBe('ana@empresa.com');
    expect(created.fullName).toBe('Ana Gómez');
    expect('passwordHash' in created).toBe(false);
    expect(repo.records[0]?.passwordHash).toBe('hashed:Password123!');

    await expect(
      createUser.execute(adminTenantB, {
        fullName: 'Duplicado',
        email: 'ana@empresa.com',
        phone: '+57 300 000 2222',
        password: 'Password123!',
        role: 'TECH',
      }),
    ).rejects.toBeInstanceOf(UserEmailAlreadyExistsError);
  });

  it('rejects non-admin actors in use cases', async () => {
    const repo = new InMemoryUsersRepository();
    const hasher: PasswordHasherPort = { hash: vi.fn(async (p) => `h:${p}`) };
    const createUser = new CreateUserUseCase(repo, hasher);
    const listUsers = new ListUsersUseCase(repo);

    await expect(
      createUser.execute(techTenantA, {
        fullName: 'Intento',
        email: 'x@a.com',
        phone: '123',
        password: 'Password123!',
        role: 'TECH',
      }),
    ).rejects.toBeInstanceOf(ForbiddenUserActionError);

    await expect(
      listUsers.execute(techTenantA, { page: 1, limit: 10 }),
    ).rejects.toBeInstanceOf(ForbiddenUserActionError);
  });

  it('lists and filters users strictly within actor tenant with pagination', async () => {
    const repo = new InMemoryUsersRepository();
    const hasher: PasswordHasherPort = { hash: vi.fn(async (p) => `h:${p}`) };
    const createUser = new CreateUserUseCase(repo, hasher);
    const listUsers = new ListUsersUseCase(repo);

    await createUser.execute(adminTenantA, {
      fullName: 'Sup A',
      email: 'sup@a.com',
      phone: '1',
      password: 'Password123!',
      role: 'SUPERVISOR',
    });
    await createUser.execute(adminTenantA, {
      fullName: 'Tech A',
      email: 'tech@a.com',
      phone: '2',
      password: 'Password123!',
      role: 'TECH',
      isActive: false,
    });
    await createUser.execute(adminTenantB, {
      fullName: 'Admin B User',
      email: 'u@b.com',
      phone: '3',
      password: 'Password123!',
      role: 'SUPERVISOR',
    });

    const pageA = await listUsers.execute(adminTenantA, { page: 1, limit: 10 });
    expect(pageA.total).toBe(2);
    expect(pageA.items.every((item) => item.tenantId === 'tenant-a')).toBe(
      true,
    );
    expect(pageA.items.every((item) => Array.isArray(item.assignedProjects) && item.assignedProjects.length === 0)).toBe(
      true,
    );

    const onlyActiveSup = await listUsers.execute(adminTenantA, {
      page: 1,
      limit: 10,
      role: 'SUPERVISOR',
      isActive: true,
    });
    expect(onlyActiveSup.total).toBe(1);
    expect(onlyActiveSup.items[0]?.email).toBe('sup@a.com');
  });

  it('enforces cross-tenant isolation on get, update, and delete', async () => {
    const repo = new InMemoryUsersRepository();
    const hasher: PasswordHasherPort = { hash: vi.fn(async (p) => `h:${p}`) };
    const createUser = new CreateUserUseCase(repo, hasher);
    const getUser = new GetUserByIdUseCase(repo);
    const updateUser = new UpdateUserUseCase(repo, hasher);
    const deleteUser = new DeleteUserUseCase(repo);

    const userInA = await createUser.execute(adminTenantA, {
      fullName: 'Carlos A',
      email: 'carlos@a.com',
      phone: '1234',
      password: 'Password123!',
      role: 'TECH',
    });

    await expect(
      getUser.execute(adminTenantB, userInA.id),
    ).rejects.toBeInstanceOf(UserNotFoundError);
    await expect(
      updateUser.execute(adminTenantB, userInA.id, { fullName: 'Hack' }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
    await expect(
      deleteUser.execute(adminTenantB, userInA.id),
    ).rejects.toBeInstanceOf(UserNotFoundError);

    const updated = await updateUser.execute(adminTenantA, userInA.id, {
      role: 'SUPERVISOR',
      password: 'NewPassword123!',
    });
    expect(updated.role).toBe('SUPERVISOR');
    expect('passwordHash' in updated).toBe(false);
    expect(repo.records[0]?.passwordHash).toBe('h:NewPassword123!');

    await expect(
      updateUser.execute(adminTenantA, userInA.id, {}),
    ).rejects.toBeInstanceOf(InvalidUserUpdateError);

    const deleted = await deleteUser.execute(adminTenantA, userInA.id);
    expect(deleted.isActive).toBe(false);
  });

  it('prevents self-deletion, self-deactivation, and self-demotion', async () => {
    const repo = new InMemoryUsersRepository();
    const hasher: PasswordHasherPort = { hash: vi.fn(async (p) => `h:${p}`) };
    const updateUser = new UpdateUserUseCase(repo, hasher);
    const deleteUser = new DeleteUserUseCase(repo);

    repo.records.push({
      id: adminTenantA.userId,
      tenantId: adminTenantA.tenantId,
      fullName: 'Admin Principal',
      email: adminTenantA.email,
      phone: '999',
      passwordHash: 'hash',
      role: 'ADMIN',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(
      deleteUser.execute(adminTenantA, adminTenantA.userId),
    ).rejects.toBeInstanceOf(SelfDeletionNotAllowedError);
    await expect(
      updateUser.execute(adminTenantA, adminTenantA.userId, {
        isActive: false,
      }),
    ).rejects.toBeInstanceOf(SelfDeletionNotAllowedError);
    await expect(
      updateUser.execute(adminTenantA, adminTenantA.userId, { role: 'TECH' }),
    ).rejects.toBeInstanceOf(ForbiddenUserActionError);
  });
});
