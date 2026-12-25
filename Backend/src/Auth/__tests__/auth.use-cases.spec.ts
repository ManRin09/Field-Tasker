import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChangePasswordUseCase } from '../application/use-cases/change-password.use-case.js';
import { GetProfileUseCase } from '../application/use-cases/get-profile.use-case.js';
import { LoginUseCase } from '../application/use-cases/login.use-case.js';
import {
  AuthUserEntity,
  type AuthenticatedAuthActor,
} from '../domain/entities/auth-user.entity.js';
import {
  AccountInactiveError,
  AuthUserNotFoundError,
  InvalidCredentialsError,
  InvalidCurrentPasswordError,
  PasswordReuseNotAllowedError,
  TenantInactiveError,
} from '../domain/errors/auth-domain.errors.js';
import type { AuthRepositoryPort } from '../domain/ports/auth-repository.port.js';
import type { AuthPasswordHasherPort } from '../domain/ports/password-hasher.port.js';
import { JwtTokenStrategy } from '../infrastructure/security/jwt-token.strategy.js';

const TEST_JWT_SECRET = 'fieldtasker-auth-unit-test-secret';

function createAuthUser(
  overrides: Partial<{
    id: string;
    tenantId: string;
    isActive: boolean;
    tenantActive: boolean;
    subscriptionStatus: 'ACTIVE' | 'CANCELED' | 'EXPIRED' | null;
    role: 'ADMIN' | 'SUPERVISOR' | 'TECH';
  }> = {},
): AuthUserEntity {
  const now = new Date('2026-01-10T10:00:00.000Z');
  return AuthUserEntity.rehydrate({
    id: overrides.id ?? 'user-1',
    tenantId: overrides.tenantId ?? 'tenant-1',
    fullName: 'Carlos Mendoza',
    email: 'carlos@redesnorte.com',
    phone: '+573001112233',
    passwordHash: 'hashed:Secret123!',
    role: overrides.role ?? 'ADMIN',
    isActive: overrides.isActive ?? true,
    tenant: {
      id: overrides.tenantId ?? 'tenant-1',
      name: 'Redes Norte S.A.S.',
      planCode: 'PRO',
      subscriptionStatus:
        overrides.subscriptionStatus === undefined
          ? 'ACTIVE'
          : overrides.subscriptionStatus,
      isActive: overrides.tenantActive ?? true,
    },
    createdAt: now,
    updatedAt: now,
  });
}

function createPasswordHasherMock(): AuthPasswordHasherPort {
  return {
    hash: vi.fn(async (plain: string) => `hashed:${plain}`),
    compare: vi.fn(
      async (plain: string, hash: string) => hash === `hashed:${plain}`,
    ),
  };
}

describe('Auth use cases and JwtTokenStrategy', () => {
  const originalSecret = process.env['JWT_SECRET'];
  const originalExpiresIn = process.env['JWT_EXPIRES_IN'];

  beforeEach(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
    process.env['JWT_EXPIRES_IN'] = '4h';
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env['JWT_SECRET'];
    } else {
      process.env['JWT_SECRET'] = originalSecret;
    }
    if (originalExpiresIn === undefined) {
      delete process.env['JWT_EXPIRES_IN'];
    } else {
      process.env['JWT_EXPIRES_IN'] = originalExpiresIn;
    }
  });

  it('LoginUseCase issues a verifiable JWT with sub, email, tenantId and role without passwordHash', async () => {
    const authUser = createAuthUser();
    const repo: AuthRepositoryPort = {
      findByEmailWithTenant: vi.fn().mockResolvedValue(authUser),
      findByIdInTenantWithTenant: vi.fn(),
      updatePasswordHashInTenant: vi.fn(),
    };
    const hasher = createPasswordHasherMock();
    const tokenStrategy = new JwtTokenStrategy();
    const useCase = new LoginUseCase(repo, hasher, tokenStrategy);

    const result = await useCase.execute({
      email: '  CARLOS@REDESNORTE.COM ',
      password: 'Secret123!',
    });

    expect(result.tokenType).toBe('Bearer');
    expect(result.expiresIn).toBe('4h');
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user.userId).toBe('user-1');
    expect(result.user.tenantId).toBe('tenant-1');
    expect(result.user.role).toBe('ADMIN');

    const verified = tokenStrategy.verifyAccessToken(result.accessToken);
    expect(verified).toEqual({
      sub: 'user-1',
      email: 'carlos@redesnorte.com',
      tenantId: 'tenant-1',
      role: 'ADMIN',
    });
  });

  it('LoginUseCase rejects invalid credentials, inactive user, and inactive tenant', async () => {
    const hasher = createPasswordHasherMock();
    const tokenStrategy = new JwtTokenStrategy();

    const repoMissing: AuthRepositoryPort = {
      findByEmailWithTenant: vi.fn().mockResolvedValue(null),
      findByIdInTenantWithTenant: vi.fn(),
      updatePasswordHashInTenant: vi.fn(),
    };
    await expect(
      new LoginUseCase(repoMissing, hasher, tokenStrategy).execute({
        email: 'missing@test.com',
        password: 'Secret123!',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);

    const repoWrongPassword: AuthRepositoryPort = {
      findByEmailWithTenant: vi.fn().mockResolvedValue(createAuthUser()),
      findByIdInTenantWithTenant: vi.fn(),
      updatePasswordHashInTenant: vi.fn(),
    };
    await expect(
      new LoginUseCase(repoWrongPassword, hasher, tokenStrategy).execute({
        email: 'carlos@redesnorte.com',
        password: 'WrongPassword!',
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);

    const repoInactiveUser: AuthRepositoryPort = {
      findByEmailWithTenant: vi
        .fn()
        .mockResolvedValue(createAuthUser({ isActive: false })),
      findByIdInTenantWithTenant: vi.fn(),
      updatePasswordHashInTenant: vi.fn(),
    };
    await expect(
      new LoginUseCase(repoInactiveUser, hasher, tokenStrategy).execute({
        email: 'carlos@redesnorte.com',
        password: 'Secret123!',
      }),
    ).rejects.toBeInstanceOf(AccountInactiveError);

    const repoInactiveTenant: AuthRepositoryPort = {
      findByEmailWithTenant: vi.fn().mockResolvedValue(
        createAuthUser({
          tenantActive: false,
          subscriptionStatus: 'CANCELED',
        }),
      ),
      findByIdInTenantWithTenant: vi.fn(),
      updatePasswordHashInTenant: vi.fn(),
    };
    await expect(
      new LoginUseCase(repoInactiveTenant, hasher, tokenStrategy).execute({
        email: 'carlos@redesnorte.com',
        password: 'Secret123!',
      }),
    ).rejects.toBeInstanceOf(TenantInactiveError);
  });

  it('GetProfileUseCase scopes lookup by actor tenantId and strips passwordHash', async () => {
    const actor: AuthenticatedAuthActor = {
      userId: 'user-1',
      tenantId: 'tenant-1',
      role: 'ADMIN',
      email: 'carlos@redesnorte.com',
    };
    const findByIdInTenantWithTenant = vi
      .fn()
      .mockResolvedValue(createAuthUser());
    const repo: AuthRepositoryPort = {
      findByEmailWithTenant: vi.fn(),
      findByIdInTenantWithTenant,
      updatePasswordHashInTenant: vi.fn(),
    };

    const profile = await new GetProfileUseCase(repo).execute(actor);
    expect(findByIdInTenantWithTenant).toHaveBeenCalledWith(
      'user-1',
      'tenant-1',
    );
    expect(profile).not.toHaveProperty('passwordHash');
    expect(profile.tenant.name).toBe('Redes Norte S.A.S.');

    const repoNotFound: AuthRepositoryPort = {
      findByEmailWithTenant: vi.fn(),
      findByIdInTenantWithTenant: vi.fn().mockResolvedValue(null),
      updatePasswordHashInTenant: vi.fn(),
    };
    await expect(
      new GetProfileUseCase(repoNotFound).execute(actor),
    ).rejects.toBeInstanceOf(AuthUserNotFoundError);
  });

  it('ChangePasswordUseCase validates current password, blocks reuse, and updates hash in tenant', async () => {
    const actor: AuthenticatedAuthActor = {
      userId: 'user-1',
      tenantId: 'tenant-1',
      role: 'ADMIN',
      email: 'carlos@redesnorte.com',
    };
    const updatedAt = new Date('2026-01-11T12:00:00.000Z');
    const updatePasswordHashInTenant = vi.fn().mockResolvedValue(updatedAt);
    const repo: AuthRepositoryPort = {
      findByEmailWithTenant: vi.fn(),
      findByIdInTenantWithTenant: vi.fn().mockResolvedValue(createAuthUser()),
      updatePasswordHashInTenant,
    };
    const hasher = createPasswordHasherMock();
    const useCase = new ChangePasswordUseCase(repo, hasher);

    await expect(
      useCase.execute(actor, {
        currentPassword: 'WrongPassword!',
        newPassword: 'NewPassword123!',
      }),
    ).rejects.toBeInstanceOf(InvalidCurrentPasswordError);

    await expect(
      useCase.execute(actor, {
        currentPassword: 'Secret123!',
        newPassword: 'Secret123!',
      }),
    ).rejects.toBeInstanceOf(PasswordReuseNotAllowedError);

    const response = await useCase.execute(actor, {
      currentPassword: 'Secret123!',
      newPassword: 'NewPassword123!',
    });

    expect(response).toEqual({
      updated: true,
      updatedAt: updatedAt.toISOString(),
    });
    expect(updatePasswordHashInTenant).toHaveBeenCalledWith(
      'user-1',
      'tenant-1',
      'hashed:NewPassword123!',
    );
  });
});
