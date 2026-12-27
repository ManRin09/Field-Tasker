import {
  type ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildAuthCookieOptions,
  parseCookieHeader,
} from '../../../Auth/infrastructure/security/auth-cookie.util.js';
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

  it('normalizes Spanish and English role aliases (Administrador, Tecnico, Técnico, Technician) and userId/company_id claims', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;

    const cases: readonly {
      claimRole: string;
      dbRole: UserRole;
      idClaim: 'sub' | 'userId';
    }[] = [
      { claimRole: 'Administrador', dbRole: 'ADMIN', idClaim: 'sub' },
      { claimRole: 'Supervisor', dbRole: 'SUPERVISOR', idClaim: 'userId' },
      { claimRole: 'Técnico', dbRole: 'TECH', idClaim: 'sub' },
      { claimRole: 'Tecnico', dbRole: 'TECH', idClaim: 'userId' },
      { claimRole: 'Technician', dbRole: 'TECH', idClaim: 'sub' },
    ];

    for (const item of cases) {
      const findUnique = vi.fn().mockResolvedValue({
        id: 'u-alias',
        tenantId: 'company-99',
        role: item.dbRole,
        email: 'user@company99.com',
        isActive: true,
        tenant: { subscription: { status: 'ACTIVE' } },
      });
      const prisma = { user: { findUnique } } as unknown as PrismaService;
      const guard = new JwtAuthGuard(reflector, prisma);

      const payload =
        item.idClaim === 'sub'
          ? { sub: 'u-alias', company_id: 'company-99', role: item.claimRole }
          : { userId: 'u-alias', company_id: 'company-99', role: item.claimRole };

      const token = jwt.sign(payload, TEST_JWT_SECRET, { algorithm: 'HS256' });
      const req = createAuthHeaderRequest(`Bearer ${token}`);
      await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
      expect(req.user?.role).toBe(item.dbRole);
      expect(req.user?.tenantId).toBe('company-99');
    }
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

  it('authenticates requests using HttpOnly session cookie without Authorization header', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const findUnique = vi.fn().mockResolvedValue({
      id: 'u-cookie',
      tenantId: 'tenant-1',
      role: 'ADMIN' as UserRole,
      email: 'admin@tenant1.com',
      isActive: true,
      tenant: { subscription: { status: 'ACTIVE' } },
    });
    const prisma = { user: { findUnique } } as unknown as PrismaService;
    const guard = new JwtAuthGuard(reflector, prisma);

    const cookieJwt = jwt.sign(
      { sub: 'u-cookie', tenantId: 'tenant-1', role: 'ADMIN' },
      TEST_JWT_SECRET,
      { algorithm: 'HS256' },
    );

    const req: Partial<AuthenticatedRequest> = {
      header: (name: string) =>
        name.toLowerCase() === 'cookie'
          ? `other=1; ${AUTH_SESSION_COOKIE_NAME}=${encodeURIComponent(cookieJwt)}`
          : undefined,
      body: {},
      query: {},
      params: {},
    };

    await expect(guard.canActivate(createContext(req))).resolves.toBe(true);
    expect(req.user).toEqual({
      userId: 'u-cookie',
      tenantId: 'tenant-1',
      role: 'ADMIN',
      email: 'admin@tenant1.com',
    });

    expect(
      parseCookieHeader(
        `a=1; ${AUTH_SESSION_COOKIE_NAME}=abc123; b=2`,
        AUTH_SESSION_COOKIE_NAME,
      ),
    ).toBe('abc123');

    const prevNodeEnv = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    try {
      const prodOpts = buildAuthCookieOptions('8h');
      expect(prodOpts.httpOnly).toBe(true);
      expect(prodOpts.secure).toBe(true);
      expect(prodOpts.sameSite).toBe('none');
      expect(prodOpts.maxAge).toBe(8 * 60 * 60 * 1000);
    } finally {
      if (prevNodeEnv === undefined) delete process.env['NODE_ENV'];
      else process.env['NODE_ENV'] = prevNodeEnv;
    }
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

  it('normalizes Spanish and English role aliases in RolesGuard checks', () => {
    const reflector = {
      getAllAndOverride: vi.fn((key: string) => {
        if (key === 'isPublic') return false;
        if (key === 'roles') return ['TECH'];
        return undefined;
      }),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(
      guard.canActivate(
        createContext({
          user: {
            userId: 'u-tech',
            tenantId: 't1',
            role: 'Técnico' as unknown as UserRole,
            email: 'tech@t1.com',
          },
        }),
      ),
    ).toBe(true);

    expect(() =>
      guard.canActivate(
        createContext({
          user: {
            userId: 'u-sup',
            tenantId: 't1',
            role: 'Supervisor' as unknown as UserRole,
            email: 'sup@t1.com',
          },
        }),
      ),
    ).toThrow(ForbiddenException);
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

    expect(() =>
      guard.canActivate(
        createContext({
          user,
          body: { company_id: 'tenant-2' },
          query: {},
          params: {},
        }),
      ),
    ).toThrow(ForbiddenException);
  });
});
