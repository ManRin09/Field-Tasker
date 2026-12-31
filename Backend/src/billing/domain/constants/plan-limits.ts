import { PlanCode as PrismaPlanCode } from '@prisma/client';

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

export type PlanBenefitCategory =
  | 'OPERATIONS'
  | 'DOCUMENTS'
  | 'STORAGE'
  | 'TEAM'
  | 'SUPPORT';

export interface PlanBenefit {
  readonly key: string;
  readonly label: string;
  readonly included: boolean;
  readonly category: PlanBenefitCategory;
  readonly highlight?: boolean;
}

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
  readonly tierOrder: number;
  readonly storageBaseGb: number;
  readonly storageLimitBytes: number;
  readonly limits: PlanNumericLimits;
  readonly features: PlanFeatureFlags;
  readonly benefits: readonly PlanBenefit[];
}

const BYTES_PER_GB = 1024 * 1024 * 1024;

/**
 * Single source of truth for plan limits, feature entitlements, and typed benefits across FieldTasker.
 * Canonical API/domain codes are LITE, PRO, and PRO_PLUS.
 * Legacy database enum value BASIC is mapped strictly at the persistence boundary via `toBillingPlanCode`.
 */
export const PLAN_LIMITS: Readonly<
  Record<BillingPlanCode, PlanEntitlementConfig>
> = {
  LITE: {
    code: 'LITE',
    displayName: 'Lite',
    tierOrder: 1,
    storageBaseGb: 10,
    storageLimitBytes: 10 * BYTES_PER_GB,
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
    benefits: [
      {
        key: 'projects_and_tasks',
        label: 'Gestión base de proyectos y tareas',
        included: true,
        category: 'OPERATIONS',
        highlight: true,
      },
      {
        key: 'actas_basic_folders',
        label: 'Actas y firmas digitalizadas con carpetas básicas',
        included: true,
        category: 'DOCUMENTS',
        highlight: true,
      },
      {
        key: 'webp_compression',
        label: 'Compresión y conversión de imágenes a .webp al subir',
        included: true,
        category: 'STORAGE',
      },
      {
        key: 'code_invites',
        label: 'Invitaciones por código alfanumérico (sin QR avanzado)',
        included: true,
        category: 'TEAM',
      },
      {
        key: 'expanded_team_and_storage',
        label: 'Hasta 20 técnicos activos y 50 GB de almacenamiento',
        included: false,
        category: 'STORAGE',
      },
      {
        key: 'hierarchical_actas_folders',
        label: 'Carpetas jerárquicas completas en Actas y Firmas (anidadas + evidencias por tarea)',
        included: false,
        category: 'DOCUMENTS',
      },
      {
        key: 'qr_and_multiformat_export',
        label: 'Códigos QR para invitaciones y descarga multiformato (webp, jpg, jpeg, png)',
        included: false,
        category: 'TEAM',
      },
      {
        key: 'standard_medium_support',
        label: 'Soporte estándar con prioridad media',
        included: false,
        category: 'SUPPORT',
      },
      {
        key: 'unlimited_team_and_150gb',
        label: 'Técnicos ilimitados y 150 GB de almacenamiento',
        included: false,
        category: 'STORAGE',
      },
      {
        key: 'advanced_audit_perceptual_export',
        label: 'Máxima trazabilidad/auditoría y mejora perceptual al exportar imágenes',
        included: false,
        category: 'DOCUMENTS',
      },
      {
        key: 'priority_support',
        label: 'Soporte prioritario',
        included: false,
        category: 'SUPPORT',
      },
    ],
  },
  PRO: {
    code: 'PRO',
    displayName: 'Pro',
    tierOrder: 2,
    storageBaseGb: 50,
    storageLimitBytes: 50 * BYTES_PER_GB,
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
    benefits: [
      {
        key: 'projects_and_tasks',
        label: 'Gestión base de proyectos y tareas',
        included: true,
        category: 'OPERATIONS',
      },
      {
        key: 'actas_basic_folders',
        label: 'Actas y firmas digitalizadas con carpetas básicas',
        included: true,
        category: 'DOCUMENTS',
      },
      {
        key: 'webp_compression',
        label: 'Compresión y conversión de imágenes a .webp al subir',
        included: true,
        category: 'STORAGE',
      },
      {
        key: 'code_invites',
        label: 'Invitaciones por código alfanumérico (sin QR avanzado)',
        included: true,
        category: 'TEAM',
      },
      {
        key: 'expanded_team_and_storage',
        label: 'Hasta 20 técnicos activos y 50 GB de almacenamiento',
        included: true,
        category: 'STORAGE',
        highlight: true,
      },
      {
        key: 'hierarchical_actas_folders',
        label: 'Carpetas jerárquicas completas en Actas y Firmas (anidadas + evidencias por tarea)',
        included: true,
        category: 'DOCUMENTS',
        highlight: true,
      },
      {
        key: 'qr_and_multiformat_export',
        label: 'Códigos QR para invitaciones y descarga multiformato (webp, jpg, jpeg, png)',
        included: true,
        category: 'TEAM',
        highlight: true,
      },
      {
        key: 'standard_medium_support',
        label: 'Soporte estándar con prioridad media',
        included: true,
        category: 'SUPPORT',
      },
      {
        key: 'unlimited_team_and_150gb',
        label: 'Técnicos ilimitados y 150 GB de almacenamiento',
        included: false,
        category: 'STORAGE',
      },
      {
        key: 'advanced_audit_perceptual_export',
        label: 'Máxima trazabilidad/auditoría y mejora perceptual al exportar imágenes',
        included: false,
        category: 'DOCUMENTS',
      },
      {
        key: 'priority_support',
        label: 'Soporte prioritario',
        included: false,
        category: 'SUPPORT',
      },
    ],
  },
  PRO_PLUS: {
    code: 'PRO_PLUS',
    displayName: 'Pro Plus',
    tierOrder: 3,
    storageBaseGb: 150,
    storageLimitBytes: 150 * BYTES_PER_GB,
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
    benefits: [
      {
        key: 'projects_and_tasks',
        label: 'Gestión base de proyectos y tareas',
        included: true,
        category: 'OPERATIONS',
      },
      {
        key: 'actas_basic_folders',
        label: 'Actas y firmas digitalizadas con carpetas básicas',
        included: true,
        category: 'DOCUMENTS',
      },
      {
        key: 'webp_compression',
        label: 'Compresión y conversión de imágenes a .webp al subir',
        included: true,
        category: 'STORAGE',
      },
      {
        key: 'code_invites',
        label: 'Invitaciones por código alfanumérico (sin QR avanzado)',
        included: true,
        category: 'TEAM',
      },
      {
        key: 'expanded_team_and_storage',
        label: 'Hasta 20 técnicos activos y 50 GB de almacenamiento',
        included: true,
        category: 'STORAGE',
      },
      {
        key: 'hierarchical_actas_folders',
        label: 'Carpetas jerárquicas completas en Actas y Firmas (anidadas + evidencias por tarea)',
        included: true,
        category: 'DOCUMENTS',
      },
      {
        key: 'qr_and_multiformat_export',
        label: 'Códigos QR para invitaciones y descarga multiformato (webp, jpg, jpeg, png)',
        included: true,
        category: 'TEAM',
      },
      {
        key: 'standard_medium_support',
        label: 'Soporte estándar con prioridad media',
        included: true,
        category: 'SUPPORT',
      },
      {
        key: 'unlimited_team_and_150gb',
        label: 'Técnicos ilimitados y 150 GB de almacenamiento',
        included: true,
        category: 'STORAGE',
        highlight: true,
      },
      {
        key: 'advanced_audit_perceptual_export',
        label: 'Máxima trazabilidad/auditoría y mejora perceptual al exportar imágenes',
        included: true,
        category: 'DOCUMENTS',
        highlight: true,
      },
      {
        key: 'priority_support',
        label: 'Soporte prioritario',
        included: true,
        category: 'SUPPORT',
        highlight: true,
      },
    ],
  },
};

export function toBillingPlanCode(
  raw: string | null | undefined,
): BillingPlanCode {
  const normalized = (raw ?? '').trim().toUpperCase().replace(/-/g, '_');
  if (normalized === 'PRO_PLUS') {
    return 'PRO_PLUS';
  }
  if (normalized === 'PRO') {
    return 'PRO';
  }
  return 'LITE';
}

export function toPrismaPlanCode(code: BillingPlanCode): PrismaPlanCode {
  switch (code) {
    case 'PRO_PLUS':
      return PrismaPlanCode.PRO_PLUS;
    case 'PRO':
      return PrismaPlanCode.PRO;
    case 'LITE':
    default:
      return PrismaPlanCode.BASIC;
  }
}

export function isUnlimitedLimit(limit: number | null): boolean {
  return limit === null || limit < 0;
}

export function getPlanConfig(planCode: string): PlanEntitlementConfig {
  return PLAN_LIMITS[toBillingPlanCode(planCode)];
}

export interface PlanBenefitDiff {
  readonly gainedBenefits: readonly PlanBenefit[];
  readonly keptBenefits: readonly PlanBenefit[];
  readonly lostBenefits: readonly PlanBenefit[];
}

export function computePlanBenefitDiff(
  currentPlanCode: BillingPlanCode | null,
  targetPlanCode: BillingPlanCode,
): PlanBenefitDiff {
  const targetBenefits = PLAN_LIMITS[targetPlanCode].benefits;
  if (!currentPlanCode) {
    return {
      gainedBenefits: targetBenefits.filter((b) => b.included),
      keptBenefits: [],
      lostBenefits: [],
    };
  }

  const currentMap = new Map(
    PLAN_LIMITS[currentPlanCode].benefits.map((b) => [b.key, b]),
  );

  const gainedBenefits: PlanBenefit[] = [];
  const keptBenefits: PlanBenefit[] = [];
  const lostBenefits: PlanBenefit[] = [];

  for (const targetBenefit of targetBenefits) {
    const currentBenefit = currentMap.get(targetBenefit.key);
    const hadIt = currentBenefit?.included === true;
    const hasIt = targetBenefit.included;

    if (!hadIt && hasIt) {
      gainedBenefits.push(targetBenefit);
    } else if (hadIt && hasIt) {
      keptBenefits.push(targetBenefit);
    } else if (hadIt && !hasIt) {
      lostBenefits.push(currentBenefit ?? targetBenefit);
    }
  }

  return { gainedBenefits, keptBenefits, lostBenefits };
}
