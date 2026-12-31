import { SubscriptionStatus, UserRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../core/types/authenticated-user.type.js';
import type { PrismaService } from '../../shared/prisma/prisma.service.js';
import { SubscriptionsController } from '../presentation/controllers/subscriptions.controller.js';
import { computeSubscriptionExpiryStatus } from '../domain/utils/subscription-expiry.util.js';
import { SubscriptionStatusService } from '../application/services/subscription-status.service.js';

describe('computeSubscriptionExpiryStatus', () => {
  it('normalizes dates to America/Bogota midnight to avoid UTC timezone drift', () => {
    // 2026-12-31T04:30:00Z is 2026-12-30 23:30 in America/Bogota (UTC-5)
    // 2027-01-02T05:00:00Z is 2027-01-02 00:00 in America/Bogota (UTC-5)
    // In UTC this would be 2 days; in America/Bogota it is exactly 3 calendar days.
    const result = computeSubscriptionExpiryStatus({
      planCode: 'PRO',
      status: SubscriptionStatus.ACTIVE,
      now: new Date('2026-12-31T04:30:00.000Z'),
      expiresAt: new Date('2027-01-02T05:00:00.000Z'),
      timeZone: 'America/Bogota',
    });

    expect(result).toEqual({
      planCode: 'PRO',
      planName: 'Pro',
      status: SubscriptionStatus.ACTIVE,
      expiresAt: '2027-01-02T05:00:00.000Z',
      daysRemaining: 3,
      isExpiringSoon: true,
      isExpired: false,
    });
  });

  it('does not alert when more than 3 calendar days remain', () => {
    const result = computeSubscriptionExpiryStatus({
      planCode: 'BASIC',
      status: SubscriptionStatus.ACTIVE,
      now: new Date('2026-12-30T15:00:00.000Z'),
      expiresAt: new Date('2027-01-03T15:00:00.000Z'),
      timeZone: 'America/Bogota',
    });

    expect(result.planName).toBe('Básico');
    expect(result.daysRemaining).toBe(4);
    expect(result.isExpiringSoon).toBe(false);
    expect(result.isExpired).toBe(false);
  });

  it.each([
    { offsetDays: 3, expectedSoon: true, expectedExpired: false },
    { offsetDays: 2, expectedSoon: true, expectedExpired: false },
    { offsetDays: 1, expectedSoon: true, expectedExpired: false },
    { offsetDays: 0, expectedSoon: true, expectedExpired: false },
    { offsetDays: -1, expectedSoon: false, expectedExpired: true },
    { offsetDays: -10, expectedSoon: false, expectedExpired: true },
  ])(
    'evaluates daysRemaining=$offsetDays correctly',
    ({ offsetDays, expectedSoon, expectedExpired }) => {
      const now = new Date('2026-12-30T15:00:00.000Z');
      const expiresAt = new Date(now.getTime() + offsetDays * 86_400_000);

      const result = computeSubscriptionExpiryStatus({
        planCode: 'PRO',
        status: SubscriptionStatus.ACTIVE,
        now,
        expiresAt,
        timeZone: 'America/Bogota',
      });

      expect(result.daysRemaining).toBe(offsetDays);
      expect(result.isExpiringSoon).toBe(expectedSoon);
      expect(result.isExpired).toBe(expectedExpired);
    },
  );

  it('marks subscription as expired when status is EXPIRED even with a future date', () => {
    const result = computeSubscriptionExpiryStatus({
      planCode: 'PRO_PLUS',
      status: SubscriptionStatus.EXPIRED,
      now: new Date('2026-12-30T15:00:00.000Z'),
      expiresAt: new Date('2027-01-02T15:00:00.000Z'),
      timeZone: 'America/Bogota',
    });

    expect(result.planName).toBe('Pro Plus');
    expect(result.isExpired).toBe(true);
    expect(result.isExpiringSoon).toBe(false);
  });

  it('handles missing/null expiresAt safely without errors or alerts', () => {
    const result = computeSubscriptionExpiryStatus({
      planCode: 'PRO_PLUS',
      status: SubscriptionStatus.ACTIVE,
      expiresAt: null,
    });

    expect(result).toEqual({
      planCode: 'PRO_PLUS',
      planName: 'Pro Plus',
      status: SubscriptionStatus.ACTIVE,
      expiresAt: null,
      daysRemaining: null,
      isExpiringSoon: false,
      isExpired: false,
    });
  });

  it('maps plan codes to human-readable Spanish names', () => {
    expect(
      computeSubscriptionExpiryStatus({ planCode: 'BASIC', expiresAt: null })
        .planName,
    ).toBe('Básico');
    expect(
      computeSubscriptionExpiryStatus({ planCode: 'PRO', expiresAt: null })
        .planName,
    ).toBe('Pro');
    expect(
      computeSubscriptionExpiryStatus({ planCode: 'PRO_PLUS', expiresAt: null })
        .planName,
    ).toBe('Pro Plus');
  });
});

describe('SubscriptionStatusService', () => {
  it('scopes query strictly by tenantId and maps subscription record', async () => {
    const findUnique = vi.fn().mockResolvedValue({
      planCode: 'PRO',
      status: SubscriptionStatus.ACTIVE,
      currentPeriodEnd: new Date('2027-01-01T15:00:00.000Z'),
    });
    const prisma = { subscription: { findUnique } } as unknown as PrismaService;
    const service = new SubscriptionStatusService(prisma);

    const status = await service.getTenantSubscriptionStatus(
      '  tenant-abc  ',
      new Date('2026-12-30T15:00:00.000Z'),
    );

    expect(findUnique).toHaveBeenCalledWith({
      where: { tenantId: 'tenant-abc' },
      select: {
        planCode: true,
        status: true,
        currentPeriodEnd: true,
      },
    });
    expect(status).toEqual({
      planCode: 'PRO',
      planName: 'Pro',
      status: SubscriptionStatus.ACTIVE,
      expiresAt: '2027-01-01T15:00:00.000Z',
      daysRemaining: 2,
      isExpiringSoon: true,
      isExpired: false,
    });
  });

  it('returns safe empty status (no throw) when tenant has no subscription record', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);
    const prisma = { subscription: { findUnique } } as unknown as PrismaService;
    const service = new SubscriptionStatusService(prisma);

    const status = await service.getTenantSubscriptionStatus('tenant-free');

    expect(status).toEqual({
      planCode: null,
      planName: null,
      status: 'NONE',
      expiresAt: null,
      daysRemaining: null,
      isExpiringSoon: false,
      isExpired: false,
    });
  });
});

describe('SubscriptionsController', () => {
  it('delegates authenticated actor.tenantId to SubscriptionStatusService', async () => {
    const expected = {
      planCode: 'BASIC' as const,
      planName: 'Básico',
      status: SubscriptionStatus.ACTIVE,
      expiresAt: '2026-12-30T20:00:00.000Z',
      daysRemaining: 0,
      isExpiringSoon: true,
      isExpired: false,
    };
    const getTenantSubscriptionStatus = vi.fn().mockResolvedValue(expected);
    const controller = new SubscriptionsController({
      getTenantSubscriptionStatus,
    } as unknown as SubscriptionStatusService);

    const actor: AuthenticatedUser = {
      userId: 'user-1',
      tenantId: 'tenant-xyz',
      email: 'admin@empresa.co',
      role: UserRole.ADMIN,
    };

    const result = await controller.getStatus(actor);
    expect(getTenantSubscriptionStatus).toHaveBeenCalledWith('tenant-xyz');
    expect(result).toEqual(expected);
  });
});
