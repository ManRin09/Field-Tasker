import { type ArgumentsHost, HttpStatus, Logger } from '@nestjs/common';
import { PlanCode as PrismaPlanCode, Prisma } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EmailAlreadyRegisteredError,
  PendingSignup,
  PendingSignupReferenceConflictError,
} from '../../../billing/domain/entities/pending-signup.entity.js';
import { PrismaPendingSignupRepository } from '../../../billing/infrastructure/persistence/prisma-pending-signup.repository.js';
import type { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { requestContextStorage } from '../../context/request-context.js';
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
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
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

  it('hides internal DB details in production HTTP response while logging requestId, code, meta, message and stack on server', () => {
    process.env['NODE_ENV'] = 'production';
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const consoleErrorSpy = vi
      .spyOn(console, 'error')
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
    const loggedMessage = String(errorSpy.mock.calls[0]?.[0] ?? '');
    expect(loggedMessage).toContain('[req-prod-p2021]');
    expect(loggedMessage).toContain('code=P2021');
    expect(loggedMessage).toContain('public.PendingSignup');
    expect(errorSpy.mock.calls[0]?.[1]).toBe(error.stack);

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      '[HttpExceptionFilter][500][Prisma]',
      expect.objectContaining({
        requestId: 'req-prod-p2021',
        code: 'P2021',
        meta: { table: 'public.PendingSignup' },
        message: expect.stringContaining('PendingSignup'),
        stack: error.stack,
      }),
    );
    expect(consoleErrorSpy.mock.invocationCallOrder[0]).toBeLessThan(
      status.mock.invocationCallOrder[0],
    );

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    const body = json.mock.calls[0]?.[0] as ApiErrorResponse;
    expect(body.message).toBe('Error interno de base de datos.');
    expect(body).not.toHaveProperty('stack');
  });

  it('maps PrismaClientInitializationError to 500 and logs errorCode with requestId', () => {
    process.env['NODE_ENV'] = 'development';
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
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

  it('maps city/country (with location fallback), expiresAt, status, and creates PENDING PaymentTransaction', async () => {
    const findManyPending = vi
      .fn()
      .mockResolvedValue([{ id: 'ps-old', reference: 'FT-OLD-001' }]);
    const updateManyPending = vi.fn().mockResolvedValue({ count: 1 });
    const updateManyPayment = vi.fn().mockResolvedValue({ count: 1 });
    const createPending = vi.fn().mockImplementation(({ data }) =>
      Promise.resolve({
        id: 'ps-1',
        ...data,
        createdAt: new Date('2026-01-10T10:00:00.000Z'),
        updatedAt: new Date('2026-01-10T10:00:00.000Z'),
      }),
    );
    const upsertPayment = vi.fn().mockResolvedValue({ id: 'pt-1' });

    const txMock = {
      pendingSignup: {
        findMany: findManyPending,
        updateMany: updateManyPending,
        create: createPending,
      },
      paymentTransaction: {
        updateMany: updateManyPayment,
        upsert: upsertPayment,
      },
    };
    const prisma = {
      $transaction: vi.fn(
        async (callback: (tx: typeof txMock) => Promise<unknown>) =>
          callback(txMock),
      ),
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

    expect(updateManyPending).toHaveBeenCalledWith({
      where: { id: { in: ['ps-old'] } },
      data: { status: 'EXPIRED' },
    });
    expect(updateManyPayment).toHaveBeenCalledWith({
      where: { reference: { in: ['FT-OLD-001'] }, status: 'PENDING' },
      data: { status: 'VOIDED' },
    });
    expect(createPending).toHaveBeenCalledWith({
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
        expiresAt: pending.expiresAt,
      }),
    });
    expect(upsertPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { reference: 'FT-1700000000-TEST01' },
        create: expect.objectContaining({
          reference: 'FT-1700000000-TEST01',
          pendingSignupId: 'ps-1',
          amountCents: 48_000_000,
          currency: 'COP',
          status: 'PENDING',
        }),
      }),
    );
    expect(saved.city).toBe('Medellín');
    expect(saved.country).toBe('Colombia');
    expect(saved.location).toBe('Medellín, Colombia');
    expect(saved.planCode).toBe('pro-plus');
  });

  it('logs Prisma error with requestId without exposing passwordHash and maps P2002 to domain conflict errors', async () => {
    const errorSpy = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const refError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        code: 'P2002',
        clientVersion: '7.10.1',
        meta: { target: ['reference'] },
      },
    );
    const emailError = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed',
      {
        code: 'P2002',
        clientVersion: '7.10.1',
        meta: { target: ['email'] },
      },
    );
    const prisma = {
      $transaction: vi
        .fn()
        .mockRejectedValueOnce(refError)
        .mockRejectedValueOnce(emailError),
    } as unknown as PrismaService;
    const repo = new PrismaPendingSignupRepository(prisma);

    const pending = PendingSignup.createNew({
      reference: 'FT-DUP-001',
      companyName: 'Redes Norte S.A.S.',
      adminName: 'Carlos Mendoza',
      email: 'carlos@redesnorte.co',
      phone: '+573001112233',
      city: 'Cali',
      country: 'Colombia',
      passwordHash: '$2b$12$superSecretHashValue',
      planCode: 'basico',
      amountInCents: 8_000_000,
      currency: 'COP',
    });

    await requestContextStorage.run({ requestId: 'req-repo-409' }, async () => {
      await expect(repo.create(pending)).rejects.toBeInstanceOf(
        PendingSignupReferenceConflictError,
      );
      await expect(repo.create(pending)).rejects.toBeInstanceOf(
        EmailAlreadyRegisteredError,
      );
    });

    expect(errorSpy).toHaveBeenCalledTimes(2);
    const logged = String(errorSpy.mock.calls[0]?.[0] ?? '');
    expect(logged).toContain('[req-repo-409]');
    expect(logged).toContain('FT-DUP-001');
    expect(logged).toContain('code=P2002');
    expect(logged).not.toContain('superSecretHashValue');
  });
});
