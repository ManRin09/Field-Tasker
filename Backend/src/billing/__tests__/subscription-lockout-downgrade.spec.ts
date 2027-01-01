import {
  type ArgumentsHost,
  ConflictException,
  type ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SubscriptionStatus, UserRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from '../../core/filters/http-exception.filter.js';
import type { PrismaService } from '../../shared/prisma/prisma.service.js';
import { PlanChangeService } from '../application/services/plan-change.service.js';
import type { PaymentGatewayPort } from '../domain/ports/payment-gateway.port.js';
import { SubscriptionActiveGuard } from '../infrastructure/guards/subscription-active.guard.js';

function createGuardContext(user?: {
  userId: string;
  tenantId: string;
  role: UserRole;
  email: string;
}): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('SubscriptionActiveGuard', () => {
  it('allows @Public and @AllowExpiredSubscription routes without querying Prisma', async () => {
    const findUnique = vi.fn();
    const prisma = { subscription: { findUnique } } as unknown as PrismaService;
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValueOnce(true),
    } as unknown as Reflector;
    const guard = new SubscriptionActiveGuard(reflector, prisma);

    await expect(guard.canActivate(createGuardContext())).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();

    const reflectorAllowExpired = {
      getAllAndOverride: vi
        .fn()
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(true),
    } as unknown as Reflector;
    const guard2 = new SubscriptionActiveGuard(reflectorAllowExpired, prisma);
    await expect(
      guard2.canActivate(
        createGuardContext({
          userId: 'u1',
          tenantId: 't1',
          role: UserRole.ADMIN,
          email: 'admin@empresa.co',
        }),
      ),
    ).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('allows ACTIVE subscription with future currentPeriodEnd', async () => {
    const prisma = {
      subscription: {
        findUnique: vi.fn().mockResolvedValue({
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: new Date(Date.now() + 5 * 86_400_000),
          planCode: 'PRO',
        }),
      },
    } as unknown as PrismaService;
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue(false),
    } as unknown as Reflector;

    const guard = new SubscriptionActiveGuard(reflector, prisma);
    await expect(
      guard.canActivate(
        createGuardContext({
          userId: 'u1',
          tenantId: 't1',
          role: UserRole.TECH,
          email: 'tech@empresa.co',
        }),
      ),
    ).resolves.toBe(true);
  });

  it.each([
    { status: SubscriptionStatus.ACTIVE, endOffsetMs: -60_000 },
    { status: SubscriptionStatus.EXPIRED, endOffsetMs: 86_400_000 },
    { status: SubscriptionStatus.PAST_DUE, endOffsetMs: 86_400_000 },
    { status: SubscriptionStatus.CANCELED, endOffsetMs: 86_400_000 },
  ])(
    'blocks ADMIN, SUPERVISOR, and TECH with structured SUBSCRIPTION_EXPIRED error for status=$status',
    async ({ status, endOffsetMs }) => {
      const prisma = {
        subscription: {
          findUnique: vi.fn().mockResolvedValue({
            status,
            currentPeriodEnd: new Date(Date.now() + endOffsetMs),
            planCode: 'PRO',
          }),
        },
      } as unknown as PrismaService;
      const reflector = {
        getAllAndOverride: vi.fn().mockReturnValue(false),
      } as unknown as Reflector;
      const guard = new SubscriptionActiveGuard(reflector, prisma);

      await expect(
        guard.canActivate(
          createGuardContext({
            userId: 'u-admin',
            tenantId: 't1',
            role: UserRole.ADMIN,
            email: 'admin@empresa.co',
          }),
        ),
      ).rejects.toMatchObject({
        status: 403,
        response: expect.objectContaining({
          code: 'SUBSCRIPTION_EXPIRED',
          role: 'ADMIN',
          isAdmin: true,
        }),
      });

      for (const role of [UserRole.SUPERVISOR, UserRole.TECH]) {
        await expect(
          guard.canActivate(
            createGuardContext({
              userId: `u-${role}`,
              tenantId: 't1',
              role,
              email: `${role.toLowerCase()}@empresa.co`,
            }),
          ),
        ).rejects.toMatchObject({
          status: 403,
          response: expect.objectContaining({
            code: 'SUBSCRIPTION_EXPIRED',
            role,
            isAdmin: false,
            message: expect.stringContaining(
              'suscripción del administrador se encuentra vencida',
            ),
          }),
        });
      }
    },
  );
});

describe('HttpExceptionFilter structured subscription & downgrade payloads', () => {
  it('preserves role, isAdmin, expiresAt, and reasons fields', () => {
    const filter = new HttpExceptionFilter();
    const jsonMock = vi.fn();
    const statusMock = vi.fn().mockReturnValue({ json: jsonMock });
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          url: '/projects',
          originalUrl: '/projects',
          requestId: 'req-sub-1',
          header: () => undefined,
        }),
        getResponse: () => ({ status: statusMock }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(
      new ForbiddenException({
        code: 'SUBSCRIPTION_EXPIRED',
        role: 'TECH',
        isAdmin: false,
        expiresAt: '2026-12-01T00:00:00.000Z',
        message: 'Suscripción vencida.',
      }),
      host,
    );

    expect(statusMock).toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'SUBSCRIPTION_EXPIRED',
        role: 'TECH',
        isAdmin: false,
        expiresAt: '2026-12-01T00:00:00.000Z',
      }),
    );

    filter.catch(
      new ConflictException({
        code: 'DOWNGRADE_LIMIT_EXCEEDED',
        reasons: [{ type: 'TECHNICIANS', current: 8, limit: 5 }],
        message: 'Límite excedido.',
      }),
      host,
    );

    expect(statusMock).toHaveBeenLastCalledWith(409);
    expect(jsonMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        code: 'DOWNGRADE_LIMIT_EXCEEDED',
        reasons: [{ type: 'TECHNICIANS', current: 8, limit: 5 }],
      }),
    );
  });
});

describe('PlanChangeService (downgrade validation)', () => {
  const createCheckoutPayload = vi.fn().mockReturnValue({
    publicKey: 'pub_test',
    reference: 'FT-REN-1',
    amountInCents: 8_000_000,
    currency: 'COP',
    signature: 'sig',
    redirectUrl: 'https://fieldtasker.onrender.com/pago/exito',
    checkoutUrl: 'https://checkout.wompi.co/p/?reference=FT-REN-1',
  });
  const paymentGateway = {
    createCheckoutPayload,
  } as unknown as PaymentGatewayPort;

  it('rejects downgrade with both TECHNICIANS and STORAGE reasons without creating Wompi checkout', async () => {
    createCheckoutPayload.mockClear();
    const txCreate = vi.fn();
    const prisma = {
      tenant: {
        findUnique: vi.fn().mockResolvedValue({
          id: 't1',
          storageUsedBytes: BigInt(12 * 1024 * 1024 * 1024),
          storageLimitBytes: BigInt(50 * 1024 * 1024 * 1024),
        }),
      },
      subscription: {
        findUnique: vi.fn().mockResolvedValue({
          planCode: 'PRO',
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: new Date('2027-01-10T00:00:00.000Z'),
        }),
      },
      user: {
        count: vi.fn().mockResolvedValue(8),
      },
      paymentTransaction: { create: txCreate },
    } as unknown as PrismaService;

    const service = new PlanChangeService(prisma, paymentGateway);

    await expect(
      service.createPlanChangeCheckout('t1', 'LITE'),
    ).rejects.toMatchObject({
      status: 409,
      response: expect.objectContaining({
        code: 'DOWNGRADE_LIMIT_EXCEEDED',
        reasons: [
          expect.objectContaining({
            type: 'TECHNICIANS',
            current: 8,
            limit: 5,
            excess: 3,
          }),
          expect.objectContaining({
            type: 'STORAGE',
            currentBytes: 12 * 1024 * 1024 * 1024,
            limitBytes: 10 * 1024 * 1024 * 1024,
          }),
        ],
        lostBenefits: expect.arrayContaining([
          expect.objectContaining({ key: 'hierarchical_actas_folders' }),
        ]),
      }),
    });

    expect(createCheckoutPayload).not.toHaveBeenCalled();
    expect(txCreate).not.toHaveBeenCalled();
  });

  it('allows eligible upgrade or compliant downgrade and records a PENDING PaymentTransaction', async () => {
    createCheckoutPayload.mockClear();
    const txCreate = vi.fn().mockResolvedValue({ id: 'tx-1' });
    const prisma = {
      tenant: {
        findUnique: vi.fn().mockResolvedValue({
          id: 't1',
          storageUsedBytes: BigInt(2 * 1024 * 1024 * 1024),
          storageLimitBytes: BigInt(50 * 1024 * 1024 * 1024),
        }),
      },
      subscription: {
        findUnique: vi.fn().mockResolvedValue({
          planCode: 'PRO',
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: new Date('2027-01-10T00:00:00.000Z'),
        }),
      },
      user: {
        count: vi.fn().mockResolvedValue(4),
      },
      paymentTransaction: { create: txCreate },
    } as unknown as PrismaService;

    const service = new PlanChangeService(prisma, paymentGateway);
    const result = await service.createPlanChangeCheckout('t1', 'LITE');

    expect(result.eligible).toBe(true);
    expect(result.isDowngrade).toBe(true);
    expect(result.lostBenefits.some((b) => b.key === 'qr_and_multiformat_export')).toBe(true);
    expect(createCheckoutPayload).toHaveBeenCalledTimes(1);
    expect(txCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tenantId: 't1',
          status: 'PENDING',
          currency: 'COP',
        }),
      }),
    );
  });

  it('returns LITE/PRO/PRO_PLUS overview with benefits[], gainedBenefits[], keptBenefits[], and lostBenefits[]', async () => {
    const prisma = {
      tenant: {
        findUnique: vi.fn().mockResolvedValue({
          id: 't1',
          storageUsedBytes: BigInt(1 * 1024 * 1024 * 1024),
          storageLimitBytes: BigInt(50 * 1024 * 1024 * 1024),
        }),
      },
      subscription: {
        findUnique: vi.fn().mockResolvedValue({
          planCode: 'PRO',
          status: SubscriptionStatus.ACTIVE,
          currentPeriodEnd: new Date('2027-01-10T00:00:00.000Z'),
        }),
      },
      user: { count: vi.fn().mockResolvedValue(2) },
      paymentTransaction: { create: vi.fn() },
    } as unknown as PrismaService;

    const service = new PlanChangeService(prisma, paymentGateway);
    const overview = await service.getSubscriptionOverview('t1');

    expect(overview.usage).toEqual({
      projects: 0,
      activeTechnicians: 2,
      activeSupervisors: 2,
      evidencesThisMonth: 0,
      storageUsedBytes: 1 * 1024 * 1024 * 1024,
      storageLimitBytes: 50 * 1024 * 1024 * 1024,
      storageSavedBytes: 0,
      storageOriginalBytes: 0,
    });

    expect(overview.plans.map((p) => p.planCode)).toEqual([
      'LITE',
      'PRO',
      'PRO_PLUS',
    ]);
    const litePlan = overview.plans.find((p) => p.planCode === 'LITE')!;
    const proPlusPlan = overview.plans.find((p) => p.planCode === 'PRO_PLUS')!;

    expect(litePlan.benefits.some((b) => !b.included)).toBe(true);
    expect(litePlan.lostBenefits.some((b) => b.key === 'hierarchical_actas_folders')).toBe(true);
    expect(litePlan.keptBenefits.some((b) => b.key === 'webp_compression')).toBe(true);

    expect(proPlusPlan.gainedBenefits.some((b) => b.key === 'priority_support')).toBe(true);
    expect(proPlusPlan.lostBenefits).toEqual([]);

    const validation = await service.validatePlanChange('t1', 'PRO_PLUS');
    expect(validation.gainedBenefits.some((b) => b.key === 'unlimited_team_and_150gb')).toBe(true);
    expect(validation.lostBenefits).toEqual([]);
  });
});
