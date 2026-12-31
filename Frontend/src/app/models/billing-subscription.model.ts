import type { DowngradeBlockReason } from '../core/models/auth.model';
import type { CheckoutIntentResponse } from './billing-checkout.model';
import type { BillingPlanCode } from './entitlements.model';
import type { SubscriptionStatus } from './subscription-status.model';

export interface PlanEligibilityItem {
  readonly code: BillingPlanCode;
  readonly name: string;
  readonly tierOrder: number;
  readonly monthlyPriceUsd: number;
  readonly amountInCents: number;
  readonly currency: string;
  readonly storageBaseGb: number;
  readonly storageLimitBytes: number;
  readonly maxTechnicians: number | null;
  readonly isCurrentPlan: boolean;
  readonly isDowngrade: boolean;
  readonly eligible: boolean;
  readonly reasons: readonly DowngradeBlockReason[];
}

export interface SubscriptionOverview {
  readonly subscription: SubscriptionStatus;
  readonly usage: {
    readonly activeTechnicians: number;
    readonly storageUsedBytes: number;
    readonly storageLimitBytes: number;
  };
  readonly plans: readonly PlanEligibilityItem[];
}

export interface PlanChangeCheckoutResponse {
  readonly eligible: true;
  readonly targetPlan: BillingPlanCode;
  readonly targetPlanName: string;
  readonly isDowngrade: boolean;
  readonly checkout: CheckoutIntentResponse;
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }
  const gb = 1024 * 1024 * 1024;
  if (bytes >= gb) {
    return `${Number((bytes / gb).toFixed(2))} GB`;
  }
  const mb = 1024 * 1024;
  if (bytes >= mb) {
    return `${Number((bytes / mb).toFixed(1))} MB`;
  }
  const kb = 1024;
  if (bytes >= kb) {
    return `${Number((bytes / kb).toFixed(1))} KB`;
  }
  return `${bytes} B`;
}
