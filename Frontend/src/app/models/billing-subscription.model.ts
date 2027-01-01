import type { DowngradeBlockReason } from '../core/models/auth.model';
import type { CheckoutIntentResponse } from './billing-checkout.model';
import type { BillingPlanCode, PlanNumericLimits } from './entitlements.model';
import type { StoragePolicySettings } from './storage-settings.model';
import type { SubscriptionStatus } from './subscription-status.model';

export type PlanBenefitCategory = 'OPERATIONS' | 'DOCUMENTS' | 'STORAGE' | 'TEAM' | 'SUPPORT';

export interface PlanBenefit {
  readonly key: string;
  readonly label: string;
  readonly included: boolean;
  readonly category: PlanBenefitCategory;
  readonly highlight?: boolean;
}

export interface PlanEligibilityItem {
  readonly planCode: BillingPlanCode;
  readonly code: BillingPlanCode;
  readonly name: string;
  readonly tierOrder: number;
  readonly monthlyPriceUsd: number;
  readonly amountInCents: number;
  readonly currency: string;
  readonly storageBaseGb: number;
  readonly storageLimitBytes: number;
  readonly maxTechnicians: number | null;
  readonly limits: PlanNumericLimits;
  readonly benefits: readonly PlanBenefit[];
  readonly gainedBenefits: readonly PlanBenefit[];
  readonly keptBenefits: readonly PlanBenefit[];
  readonly lostBenefits: readonly PlanBenefit[];
  readonly isCurrentPlan: boolean;
  readonly isDowngrade: boolean;
  readonly eligible: boolean;
  readonly reasons: readonly DowngradeBlockReason[];
}

export interface PlanChangeValidationResponse {
  readonly targetPlan: BillingPlanCode;
  readonly targetPlanName: string;
  readonly isDowngrade: boolean;
  readonly eligible: boolean;
  readonly reasons: readonly DowngradeBlockReason[];
  readonly gainedBenefits: readonly PlanBenefit[];
  readonly keptBenefits: readonly PlanBenefit[];
  readonly lostBenefits: readonly PlanBenefit[];
  readonly activeTechniciansCount: number;
  readonly storageUsedBytes: number;
}

export interface SubscriptionOverview {
  readonly subscription: SubscriptionStatus;
  readonly usage: {
    readonly projects?: number;
    readonly activeTechnicians: number;
    readonly activeSupervisors?: number;
    readonly evidencesThisMonth?: number;
    readonly storageUsedBytes: number;
    readonly storageLimitBytes: number;
    readonly storageSavedBytes?: number;
    readonly storageOriginalBytes?: number;
  };
  readonly storageSettings?: StoragePolicySettings;
  readonly plans: readonly PlanEligibilityItem[];
}

export interface PlanChangeCheckoutResponse {
  readonly eligible: true;
  readonly targetPlan: BillingPlanCode;
  readonly targetPlanName: string;
  readonly isDowngrade: boolean;
  readonly gainedBenefits: readonly PlanBenefit[];
  readonly keptBenefits: readonly PlanBenefit[];
  readonly lostBenefits: readonly PlanBenefit[];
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
