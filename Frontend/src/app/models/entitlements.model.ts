import { ApiRequestError, isEntitlementApiError } from '../core/models/auth.model';

export type BillingPlanCode = 'LITE' | 'PRO' | 'PRO_PLUS';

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
  readonly maxProjects: number | null;
  readonly maxSupervisors: number | null;
  readonly maxTechnicians: number | null;
  readonly maxEvidencesPerMonth: number | null;
}

export interface PlanFeatureFlags {
  readonly canExportPdf: boolean;
  readonly canUseQrCheckIn: boolean;
  readonly canConnectGoogleDrive: boolean;
  readonly customBranding: boolean;
}

export interface TenantEntitlementUsage {
  readonly projects: number;
  readonly supervisors: number;
  readonly technicians: number;
  readonly evidencesThisMonth: number;
}

export interface TenantEntitlements {
  readonly plan: BillingPlanCode;
  readonly planName: string;
  readonly status: 'ACTIVE' | 'PAST_DUE' | 'CANCELED' | 'EXPIRED' | 'INACTIVE';
  readonly projectId?: string | null;
  readonly limits: PlanNumericLimits;
  readonly usage: TenantEntitlementUsage;
  readonly features: PlanFeatureFlags;
}

export interface PlanUpgradeNotice {
  readonly code: 'PLAN_LIMIT_REACHED' | 'FEATURE_NOT_AVAILABLE' | 'PLAN_QR_NOT_ALLOWED';
  readonly title: string;
  readonly message: string;
  readonly limit: string | null;
  readonly feature: string | null;
  readonly recommendedPlan: 'PRO' | 'PRO PLUS';
}

export function formatPlanDisplayName(plan: BillingPlanCode | string | null | undefined): string {
  switch ((plan ?? '').trim().toUpperCase()) {
    case 'PRO_PLUS':
    case 'PRO-PLUS':
    case 'PRO PLUS':
      return 'PRO PLUS';
    case 'PRO':
      return 'PRO';
    case 'LITE':
    case 'BASIC':
    case 'BASICO':
    default:
      return 'LITE';
  }
}

export function isUnlimited(max: number | null | undefined): boolean {
  return max === null || max === undefined || max < 0;
}

export function computeUsagePercent(used: number, max: number | null): number {
  if (isUnlimited(max) || !max || max <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((used / max) * 100));
}

export function buildPlanUpgradeNotice(error: unknown): PlanUpgradeNotice | null {
  if (!isEntitlementApiError(error)) {
    return null;
  }

  const err = error as ApiRequestError;
  const code = err.code as
    | 'PLAN_LIMIT_REACHED'
    | 'FEATURE_NOT_AVAILABLE'
    | 'PLAN_QR_NOT_ALLOWED';

  const recommendedPlan: 'PRO' | 'PRO PLUS' =
    err.feature === 'customBranding' ? 'PRO PLUS' : 'PRO';

  const title =
    code === 'PLAN_LIMIT_REACHED'
      ? 'Límite de tu plan alcanzado'
      : code === 'PLAN_QR_NOT_ALLOWED'
        ? 'Código QR no disponible en tu plan'
        : 'Función no incluida en tu plan actual';

  return {
    code,
    title,
    message: err.message,
    limit: err.limit,
    feature: err.feature,
    recommendedPlan,
  };
}
