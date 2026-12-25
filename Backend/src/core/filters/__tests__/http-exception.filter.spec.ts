import { type ArgumentsHost, HttpStatus, Logger } from '@nestjs/common';
import { PlanCode as PrismaPlanCode, Prisma } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PendingSignup } from '../../../modules/billing/domain/entities/pending-signup.entity.js';
import { PrismaPendingSignupRepository } from '../../../modules/billing/infrastructure/persistence/prisma-pending-signup.repository.js';
import type { PrismaService } from '../../../shared/prisma/prisma.service.js';
import type { AuthenticatedRequest } from '../../types/authenticated-user.type.js';
import {
  type ApiErrorResponse,
  HttpExceptionFilter,
} from '../http-exception.filter.js';

function createHostMock(requestId = 'req-test-123') {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const request: Partial<AuthenticatedRequest> = {
    method: 'POST',
    originalUrl: '/billing/checkout-intents',
    url: '/billing/checkout-intents',
    requestId,
    header: () => undefined,
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json };
}

describe('HttpExceptionFilter (Prisma diagnostics & status mapping)', () => {
  const originalNodeEnv = process.env['NODE_ENV'];

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalNodeEnv === undefined) {
      delete process.env['NODE_ENV'];
    } else {
      process.env['NODE_ENV'] = originalNodeEnv;
    }
  });

  it('maps P2002 unique conflicts to 409 and logs code, meta, cause with requestId before responding', () => {
    process.env['NODE_ENV'] = 'development';
    const warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { host, status, json } = createHostMock('req-p2002');
    const filter = new HttpExceptionFilter();

    const error = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed on the fields: (`reference`)',
      {
        code: 'P2002',
        clientVersion: '7.10.1',
        meta: { modelName: 'PendingSignup', target: ['reference'] },
      },
    );

    filter.catch(error, host);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const logged = String(warnSpy.mock.calls[0]?.[0] ?? '');
    expect(logged).toContain('[req-p2002]');
    expect(logged).toContain('code=P2002');
    expect(logged).toContain('PendingSignup');
    expect(logged).toContain('cause=');
    expect(warnSpy.mock.invocationCallOrder[0]).toBeLessThan(
      status.mock.invocationCallOrder[0],
    );

    expect(status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    const body = json.mock.calls[0]?.[0] as ApiErrorResponse;
    expect(body.statusCode).toBe(HttpStatus.CONFLICT);
    expect(body.requestId).toBe('req-p2002');
    expect(String(body.message)).toContain('P2002');
  });

  it('maps schema/DB Prisma errors (P2021/P2022/P2010) to 500 instead of 400 and logs code/meta/cause', () => {
    process.env['NODE_ENV'] = 'development';
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { host, status, json } = createHostMock('req-p2022');
    const filter = new HttpExceptionFilter();

    const error = new Prisma.PrismaClientKnownRequestError(
      'The column `PendingSignup.location` does not exist in the current database.',
      {
        code: 'P2022',
        clientVersion: '7.10.1',
        meta: {
          modelName: 'PendingSignup',
          column: 'PendingSignup.location',
          driverAdapterError: { kind: 'ColumnNotFound', originalCode: '42703' },
        },
      },
    );

    filter.catch(error, host);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = String(errorSpy.mock.calls[0]?.[0] ?? '');
    expect(logged).toContain('[req-p2022]');
    expect(logged).toContain('code=P2022');
    expect(logged).toContain('42703');
    expect(errorSpy.mock.invocationCallOrder[0]).toBeLessThan(
      status.mock.invocationCallOrder[0],
    );

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    const body = json.mock.calls[0]?.[0] as ApiErrorResponse;
    expect(body.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(String(body.message)).toContain('P2022');
  });

  it('hides internal DB details in production while keeping 500 status and server logging', () => {
    process.env['NODE_ENV'] = 'production';
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { host, status, json } = createHostMock('req-prod-p2021');
    const filter = new HttpExceptionFilter();

    const error = new Prisma.PrismaClientKnownRequestError(
      'The table `public.PendingSignup` does not exist.',
      {
        code: 'P2021',
        clientVersion: '7.10.1',
        meta: { table: 'public.PendingSignup' },
      },
    );

    filter.catch(error, host);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0]?.[0] ?? '')).toContain('code=P2021');
    expect(errorSpy.mock.calls[0]?.[1]).toBeUndefined();

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    const body = json.mock.calls[0]?.[0] as ApiErrorResponse;
    expect(body.message).toBe('Error interno de base de datos.');
  });

  it('maps PrismaClientInitializationError to 500 and logs errorCode with requestId', () => {
    process.env['NODE_ENV'] = 'development';
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { host, status } = createHostMock('req-init-p1001');
    const filter = new HttpExceptionFilter();

    const error = new Prisma.PrismaClientInitializationError(
      'Can not reach database server',
      '7.10.1',
      'P1001',
    );

    filter.catch(error, host);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = String(errorSpy.mock.calls[0]?.[0] ?? '');
    expect(logged).toContain('[req-init-p1001]');
    expect(logged).toContain('code=P1001');
    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
  });

  it('maps P2000 input length errors to 400 and logs details with requestId', () => {
    process.env['NODE_ENV'] = 'development';
    const warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { host, status } = createHostMock('req-p2000');
    const filter = new HttpExceptionFilter();

    const error = new Prisma.PrismaClientKnownRequestError(
      'Value too long for column',
      {
        code: 'P2000',
        clientVersion: '7.10.1',
        meta: { column_name: 'phone' },
      },
    );

    filter.catch(error, host);

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0]?.[0] ?? '')).toContain('code=P2000');
    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
  });
});

describe('PrismaPendingSignupRepository schema mapping', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps location, planCode, phone, passwordHash, and reference to PendingSignup columns', async () => {
    const createMock = vi.fn().mockImplementation(({ data }) =>
      Promise.resolve({
        id: 'ps-1',
        ...data,
        createdAt: new Date('2026-01-10T10:00:00.000Z'),
        updatedAt: new Date('2026-01-10T10:00:00.000Z'),
      }),
    );
    const prisma = {
      pendingSignup: { create: createMock },
      user: { findUnique: vi.fn() },
    } as unknown as PrismaService;
    const repo = new PrismaPendingSignupRepository(prisma);

    const pending = PendingSignup.createNew({
      reference: 'FT-1700000000-TEST01',
      companyName: 'Redes Norte S.A.S.',
      adminName: 'Carlos Mendoza',
      email: 'carlos@redesnorte.co',
      phone: '+573001112233',
      location: 'Medellín, Colombia',
      passwordHash: '$2b$12$fakehash',
      planCode: 'pro-plus',
      amountInCents: 48_000_000,
      currency: 'COP',
      ttlMinutes: 60,
    });

    const saved = await repo.create(pending);

    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        reference: 'FT-1700000000-TEST01',
        planCode: PrismaPlanCode.PRO_PLUS,
        companyName: 'Redes Norte S.A.S.',
        adminName: 'Carlos Mendoza',
        email: 'carlos@redesnorte.co',
        phone: '+573001112233',
        city: 'Medellín',
        country: 'Colombia',
        passwordHash: '$2b$12$fakehash',
        amountCents: 48_000_000,
        currency: 'COP',
        status: 'PENDING_PAYMENT',
      }),
    });
    expect(saved.location).toBe('Medellín, Colombia');
    expect(saved.planCode).toBe('pro-plus');
  });

  it('logs Prisma error metadata without exposing passwordHash when create fails', async () => {
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const prismaError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        code: 'P2002',
        clientVersion: '7.10.1',
        meta: { target: ['reference'] },
      },
    );
    const prisma = {
      pendingSignup: { create: vi.fn().mockRejectedValue(prismaError) },
    } as unknown as PrismaService;
    const repo = new PrismaPendingSignupRepository(prisma);

    const pending = PendingSignup.createNew({
      reference: 'FT-DUP-001',
      companyName: 'Redes Norte S.A.S.',
      adminName: 'Carlos Mendoza',
      email: 'carlos@redesnorte.co',
      phone: '+573001112233',
      passwordHash: '$2b$12$superSecretHashValue',
      planCode: 'basico',
      amountInCents: 8_000_000,
      currency: 'COP',
    });

    await expect(repo.create(pending)).rejects.toBe(prismaError);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const logged = String(errorSpy.mock.calls[0]?.[0] ?? '');
    expect(logged).toContain('FT-DUP-001');
    expect(logged).toContain('code=P2002');
    expect(logged).not.toContain('superSecretHashValue');
  });
});
