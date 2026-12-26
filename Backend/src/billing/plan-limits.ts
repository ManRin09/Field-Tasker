import type { PlanCode as PrismaPlanCode } from '@prisma/client';

export type BillingPlanCode = PrismaPlanCode;

export type NumericLimitKey =
  | 'maxProjects'
  | 'maxSupervisors'
  | 'maxTechnicians'
  | 'maxEvidencesPerMonth';

export type PlanFeatureKey =
  | 'canExportPdf'
  | 'canUseQrCheckIn'
  | 'canConnectGoogleDrive'
  | 'customBranding';

export interface PlanNumericLimits {
  /** Maximum active projects for the tenant. `null` means unlimited. */
  readonly maxProjects: number | null;
  /** Maximum active supervisors for the tenant. `null` means unlimited. */
  readonly maxSupervisors: number | null;
  /** Maximum active technicians for the tenant. `null` means unlimited. */
  readonly maxTechnicians: number | null;
  /** Maximum uploaded evidences per calendar month. `null` means unlimited. */
  readonly maxEvidencesPerMonth: number | null;
}

export interface PlanFeatureFlags {
  readonly canExportPdf: boolean;
  readonly canUseQrCheckIn: boolean;
  readonly canConnectGoogleDrive: boolean;
  readonly customBranding: boolean;
}

export interface PlanEntitlementConfig {
  readonly code: BillingPlanCode;
  readonly displayName: string;
  readonly limits: PlanNumericLimits;
  readonly features: PlanFeatureFlags;
}

/**
 * Single source of truth for plan limits and feature entitlements across FieldTasker.
 * `null` indicates unlimited quota (used in PRO_PLUS).
 */
export const PLAN_LIMITS: Readonly<
  Record<BillingPlanCode, PlanEntitlementConfig>
> = {
  BASIC: {
    code: 'BASIC',
    displayName: 'BASIC',
    limits: {
      maxProjects: 5,
      maxSupervisors: 1,
      maxTechnicians: 5,
      maxEvidencesPerMonth: 200,
    },
    features: {
      canExportPdf: true,
      canUseQrCheckIn: false,
      canConnectGoogleDrive: false,
      customBranding: false,
    },
  },
  PRO: {
    code: 'PRO',
    displayName: 'PRO',
    limits: {
      maxProjects: 25,
      maxSupervisors: 5,
      maxTechnicians: 20,
      maxEvidencesPerMonth: 2000,
    },
    features: {
      canExportPdf: true,
      canUseQrCheckIn: true,
      canConnectGoogleDrive: true,
      customBranding: false,
    },
  },
  PRO_PLUS: {
    code: 'PRO_PLUS',
    displayName: 'PRO PLUS',
    limits: {
      maxProjects: null,
      maxSupervisors: null,
      maxTechnicians: null,
      maxEvidencesPerMonth: null,
    },
    features: {
      canExportPdf: true,
      canUseQrCheckIn: true,
      canConnectGoogleDrive: true,
      customBranding: true,
    },
  },
};

export function isUnlimitedLimit(limit: number | null): boolean {
  return limit === null || limit < 0;
}

export function getPlanConfig(planCode: BillingPlanCode): PlanEntitlementConfig {
  return PLAN_LIMITS[planCode];
}
