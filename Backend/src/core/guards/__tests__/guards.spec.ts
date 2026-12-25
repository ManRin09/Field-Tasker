import {
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../../shared/prisma/prisma.service.js';
import type { AuthenticatedRequest } from '../../types/authenticated-user.type.js';
import { JwtAuthGuard } from '../jwt-auth.guard.js';
import { RolesGuard } from '../roles.guard.js';
import { TenantScopeGuard } from '../tenant-scope.guard.js';

const TEST_JWT_SECRET = 'test-secret-key-for-fieldtasker-guards';

function createContext(
  request: Partial<AuthenticatedRequest>,
): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => class DummyController {},
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
}

function createAuthHeaderRequest(
  authorization?: string,
  overrides: Partial<AuthenticatedRequest> = {},
): Partial<AuthenticatedRequest> {
  return {
    header: (name: string) =>
      name.toLowerCase() === 'authorization' ? authorization : undefined,
    body: {},
    query: {},
    params: {},
    ...overrides,
  };
}

describe('JwtAuthGuard', () => {
  const originalSecret = process.env['JWT_SECRET'];

  beforeEach(() => {
    process.env['JWT_SECRET'] = TEST_JWT_SECRET;
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env['JWT_SECRET'];
    } else {
      process.env['JWT_SECRET'] = originalSecret;
    }
  });

  it('allows @Public routes without token', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(true),
    } as unknown as Reflector;
    const prisma = {
      user: { findUnique: vi.fn() },
    } as unknown as PrismaService;
    const guard = new JwtAuthGuard(reflector, prisma);

    await expect(
      guard.canActivate(createContext(createAuthHeaderRequest())),
    ).resolves.toBe(true);
  });

  it('returns 401 when token is missing, invalid, or lacks sub/tenantId/role', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const prisma = {
      user: { findUnique: vi.fn() },
    } as unknown as PrismaService;
    const guard = new JwtAuthGuard(reflector, prisma);

    await expect(
      guard.canActivate(createContext(createAuthHeaderRequest())),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const incompleteToken = jwt.sign(
      { sub: 'u1', tenantId: 't1' },
      TEST_JWT_SECRET,
      {
        algorithm: 'HS256',
      },
    );
    await expect(
      guard.canActivate(
        createContext(createAuthHeaderRequest(`Bearer ${incompleteToken}`)),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const expiredToken = jwt.sign(
      { sub: 'u1', tenantId: 't1', role: 'ADMIN' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: -10 },
    );
    await expect(
      guard.canActivate(
        createContext(createAuthHeaderRequest(`Bearer ${expiredToken}`)),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects tenantId/role mismatch and populates request.user when valid (normalizing role)', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const findUnique = vi.fn().mockResolvedValue({
      id: 'u1',
      tenantId: 'tenant-1',
      role: 'ADMIN' as UserRole,
      email: 'admin@tenant1.com',
      isActive: true,
    });
    const prisma = { user: { findUnique } } as unknown as PrismaService;
    const guard = new JwtAuthGuard(reflector, prisma);

    const wrongTenantToken = jwt.sign(
      { sub: 'u1', tenantId: 'tenant-other', role: 'ADMIN' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256' },
    );
    await expect(
      guard.canActivate(
        createContext(createAuthHeaderRequest(`Bearer ${wrongTenantToken}`)),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const validToken = jwt.sign(
      { sub: 'u1', tenantId: 'tenant-1', role: 'admin' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256' },
    );
    const req = createAuthHeaderRequest(`Bearer ${validToken}`);
    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.user).toEqual({
      userId: 'u1',
      tenantId: 'tenant-1',
      role: 'ADMIN',
      email: 'admin@tenant1.com',
    });
  });

  it('rejects tokens when the tenant subscription is not ACTIVE', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const findUnique = vi.fn().mockResolvedValue({
      id: 'u1',
      tenantId: 'tenant-1',
      role: 'ADMIN' as UserRole,
      email: 'admin@tenant1.com',
      isActive: true,
      tenant: {
        subscription: {
          status: 'CANCELED',
        },
      },
    });
    const prisma = { user: { findUnique } } as unknown as PrismaService;
    const guard = new JwtAuthGuard(reflector, prisma);

    const token = jwt.sign(
      { sub: 'u1', tenantId: 'tenant-1', role: 'ADMIN' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256' },
    );

    await expect(
      guard.canActivate(createContext(createAuthHeaderRequest(`Bearer ${token}`))),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('RolesGuard', () => {
  it('allows matching normalized role and rejects missing or mismatched role with 403', () => {
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => {
        if (key === 'isPublic') return false;
        if (key === 'roles') return ['ADMIN'];
        return undefined;
      }),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(
      guard.canActivate(
        createContext({
          user: {
            userId: 'u1',
            tenantId: 't1',
            role: 'ADMIN',
            email: 'a@t1.com',
          },
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        createContext({
          user: {
            userId: 'u2',
            tenantId: 't1',
            role: 'TECH',
            email: 't@t1.com',
          },
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() => guard.canActivate(createContext({}))).toThrow(
      ForbiddenException,
    );
  });
});

describe('TenantScopeGuard', () => {
  it('blocks cross-tenant tenantId injection in body, nested objects, query, and arrays', () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const guard = new TenantScopeGuard(reflector);

    const user = {
      userId: 'u1',
      tenantId: 'tenant-1',
      role: 'ADMIN' as UserRole,
      email: 'a@t1.com',
    };

    expect(
      guard.canActivate(
        createContext({
          user,
          body: { fullName: 'Ok' },
          query: {},
          params: {},
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        createContext({
          user,
          body: { tenantId: 'tenant-2' },
          query: {},
          params: {},
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      guard.canActivate(
        createContext({
          user,
          body: { filter: { empresa_id: 'tenant-2' } },
          query: {},
          params: {},
        }),
      ),
    ).toThrow(ForbiddenException);

    expect(() =>
      guard.canActivate(
        createContext({
          user,
          body: {},
          query: { tenantId: ['tenant-2'] },
          params: {},
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
