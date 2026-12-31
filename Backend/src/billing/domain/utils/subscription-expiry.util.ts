import { type PlanCode as PrismaPlanCode, SubscriptionStatus } from '@prisma/client';
import {
  type BillingPlanCode,
  toBillingPlanCode,
} from '../constants/plan-limits.js';

export const SUBSCRIPTION_EXPIRY_WARNING_DAYS = 3;
export const DEFAULT_SUBSCRIPTION_TIMEZONE = 'America/Bogota';

const MS_PER_DAY = 86_400_000;

export interface SubscriptionStatusDto {
  readonly planCode: BillingPlanCode | null;
  readonly planName: string | null;
  readonly status: SubscriptionStatus | 'NONE';
  readonly expiresAt: string | null;
  readonly daysRemaining: number | null;
  readonly isExpiringSoon: boolean;
  readonly isExpired: boolean;
}

export interface ComputeSubscriptionExpiryInput {
  readonly planCode?: BillingPlanCode | PrismaPlanCode | null;
  readonly status?: SubscriptionStatus | null;
  readonly expiresAt?: Date | string | null;
  readonly now?: Date;
  readonly timeZone?: string;
}

const PLAN_DISPLAY_NAMES: Readonly<Record<BillingPlanCode, string>> = {
  LITE: 'Lite',
  PRO: 'Pro',
  PRO_PLUS: 'Pro Plus',
};

export function resolvePlanDisplayName(
  planCode?: BillingPlanCode | PrismaPlanCode | null,
): string | null {
  if (!planCode) {
    return null;
  }
  return PLAN_DISPLAY_NAMES[toBillingPlanCode(planCode)] ?? null;
}

export function resolveSubscriptionTimeZone(rawTimeZone?: string): string {
  const candidate =
    (rawTimeZone ?? process.env['SUBSCRIPTION_TIMEZONE'] ?? '').trim() ||
    DEFAULT_SUBSCRIPTION_TIMEZONE;

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_SUBSCRIPTION_TIMEZONE;
  }
}

export function toTimeZoneMidnightUtcMs(date: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);

  return Date.UTC(year, month - 1, day);
}

export function computeSubscriptionExpiryStatus(
  input: ComputeSubscriptionExpiryInput,
): SubscriptionStatusDto {
  const planCode = input.planCode ? toBillingPlanCode(input.planCode) : null;
  const planName = resolvePlanDisplayName(planCode);
  const status: SubscriptionStatus | 'NONE' = input.status ?? 'NONE';

  if (input.expiresAt === null || input.expiresAt === undefined) {
    return {
      planCode,
      planName,
      status,
      expiresAt: null,
      daysRemaining: null,
      isExpiringSoon: false,
      isExpired: false,
    };
  }

  const expiresAtDate =
    input.expiresAt instanceof Date
      ? input.expiresAt
      : new Date(input.expiresAt);

  if (Number.isNaN(expiresAtDate.getTime())) {
    return {
      planCode,
      planName,
      status,
      expiresAt: null,
      daysRemaining: null,
      isExpiringSoon: false,
      isExpired: false,
    };
  }

  const now = input.now ?? new Date();
  const timeZone = resolveSubscriptionTimeZone(input.timeZone);
  const daysRemaining = Math.round(
    (toTimeZoneMidnightUtcMs(expiresAtDate, timeZone) -
      toTimeZoneMidnightUtcMs(now, timeZone)) /
      MS_PER_DAY,
  );

  const isExpired =
    daysRemaining < 0 || input.status === SubscriptionStatus.EXPIRED;
  const isExpiringSoon =
    !isExpired &&
    daysRemaining >= 0 &&
    daysRemaining <= SUBSCRIPTION_EXPIRY_WARNING_DAYS;

  return {
    planCode,
    planName,
    status,
    expiresAt: expiresAtDate.toISOString(),
    daysRemaining,
    isExpiringSoon,
    isExpired,
  };
}
