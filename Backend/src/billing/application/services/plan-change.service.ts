import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common';
import { PaymentStatus, UserRole } from '@prisma/client';
import {
  PROJECTS_REPOSITORY_PORT,
  type ProjectsRepositoryPort,
} from '../../../projects/domain/ports/projects.repository.port.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import { StorageSettingsService } from '../../../storage/application/services/storage-settings.service.js';
import { DEFAULT_STORAGE_SETTINGS } from '../../../storage/domain/constants/storage-policy.constants.js';
import type { StoragePolicySettings } from '../../../storage/domain/entities/storage-settings.entity.js';
import {
  type BillingPlanCode,
  computePlanBenefitDiff,
  getPlanConfig,
  type PlanBenefit,
  type PlanNumericLimits,
  toBillingPlanCode,
} from '../../domain/constants/plan-limits.js';
import { Plan } from '../../domain/entities/plan.entity.js';
import {
  type CheckoutGatewayPayload,
  PAYMENT_GATEWAY_PORT,
  type PaymentGatewayPort,
} from '../../domain/ports/payment-gateway.port.js';
import {
  computeSubscriptionExpiryStatus,
  resolvePlanDisplayName,
  type SubscriptionStatusDto,
} from '../../domain/utils/subscription-expiry.util.js';

export type DowngradeBlockReason =
  | {
      readonly type: 'TECHNICIANS';
      readonly current: number;
      readonly limit: number;
      readonly excess: number;
      readonly message: string;
    }
  | {
      readonly type: 'STORAGE';
      readonly currentBytes: number;
      readonly limitBytes: number;
      readonly excessBytes: number;
      readonly message: string;
    };

export interface PlanChangeValidationDto {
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

export interface PlanEligibilityItemDto {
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

export interface SubscriptionOverviewDto {
  readonly subscription: SubscriptionStatusDto;
  readonly usage: {
    readonly projects: number;
    readonly activeTechnicians: number;
    readonly activeSupervisors: number;
    readonly evidencesThisMonth: number;
    readonly storageUsedBytes: number;
    readonly storageLimitBytes: number;
    readonly storageSavedBytes?: number;
    readonly storageOriginalBytes?: number;
  };
  readonly storageSettings?: StoragePolicySettings;
  readonly plans: readonly PlanEligibilityItemDto[];
}

export interface PlanChangeResultDto {
  readonly eligible: true;
  readonly targetPlan: BillingPlanCode;
  readonly targetPlanName: string;
  readonly isDowngrade: boolean;
  readonly gainedBenefits: readonly PlanBenefit[];
  readonly keptBenefits: readonly PlanBenefit[];
  readonly lostBenefits: readonly PlanBenefit[];
  readonly checkout: CheckoutGatewayPayload;
}

const PLAN_ORDER: readonly BillingPlanCode[] = ['LITE', 'PRO', 'PRO_PLUS'];
const PLAN_USD_PRICE: Readonly<Record<BillingPlanCode, number>> = {
  LITE: 20,
  PRO: 60,
  PRO_PLUS: 120,
};

const BYTES_PER_KB = 1024;
const BYTES_PER_MB = 1024 * 1024;
const BYTES_PER_GB = 1024 * 1024 * 1024;

export function formatBytesHuman(bytes: bigint | number): string {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) {
    return '0 B';
  }
  if (num >= BYTES_PER_GB) {
    return `${Number((num / BYTES_PER_GB).toFixed(2))} GB`;
  }
  if (num >= BYTES_PER_MB) {
    return `${Number((num / BYTES_PER_MB).toFixed(1))} MB`;
  }
  if (num >= BYTES_PER_KB) {
    return `${Number((num / BYTES_PER_KB).toFixed(1))} KB`;
  }
  return `${num} B`;
}

export function normalizeBillingPlanCode(raw: string): BillingPlanCode {
  const plan = Plan.fromCode(raw);
  switch (plan.code) {
    case 'lite':
      return 'LITE';
    case 'pro':
      return 'PRO';
    case 'pro-plus':
      return 'PRO_PLUS';
  }
}

@Injectable()
export class PlanChangeService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_GATEWAY_PORT)
    private readonly paymentGateway: PaymentGatewayPort,
    @Optional()
    @Inject(forwardRef(() => PROJECTS_REPOSITORY_PORT))
    private readonly projectsRepository?: ProjectsRepositoryPort,
    @Optional()
    private readonly storageSettingsService?: StorageSettingsService,
  ) {}

  async validatePlanChange(
    tenantId: string,
    targetPlanCode: BillingPlanCode,
  ): Promise<PlanChangeValidationDto> {
    const normalizedTenantId = tenantId.trim();
    const [tenant, subscription, activeTechniciansCount] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: normalizedTenantId },
        select: {
          id: true,
          storageUsedBytes: true,
          storageLimitBytes: true,
          storageSavedBytes: true,
          storageOriginalBytes: true,
        },
      }),
      this.prisma.subscription.findUnique({
        where: { tenantId: normalizedTenantId },
        select: { planCode: true, status: true, currentPeriodEnd: true },
      }),
      this.prisma.user.count({
        where: {
          tenantId: normalizedTenantId,
          role: UserRole.TECH,
          isActive: true,
        },
      }),
    ]);

    if (!tenant) {
      throw new NotFoundException('No se encontró la empresa solicitada.');
    }

    return this.evaluateEligibility({
      currentPlanCode: subscription?.planCode
        ? toBillingPlanCode(subscription.planCode)
        : null,
      targetPlanCode,
      activeTechniciansCount,
      storageUsedBytes: tenant.storageUsedBytes,
    });
  }

  async getSubscriptionOverview(
    tenantId: string,
  ): Promise<SubscriptionOverviewDto> {
    const normalizedTenantId = tenantId.trim();
    const projectStatsPromise = this.projectsRepository?.getTenantUsageStats
      ? this.projectsRepository.getTenantUsageStats(normalizedTenantId)
      : this.prisma.project?.count
        ? this.prisma.project
            .count({ where: { tenantId: normalizedTenantId } })
            .then((projects) => ({ projects, evidencesThisMonth: 0 }))
        : Promise.resolve({ projects: 0, evidencesThisMonth: 0 });

    const [
      tenant,
      subscription,
      activeTechniciansCount,
      activeSupervisorsCount,
      projectStats,
    ] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: normalizedTenantId },
        select: {
          id: true,
          storageUsedBytes: true,
          storageLimitBytes: true,
          storageSavedBytes: true,
          storageOriginalBytes: true,
        },
      }),
      this.prisma.subscription.findUnique({
        where: { tenantId: normalizedTenantId },
        select: { planCode: true, status: true, currentPeriodEnd: true },
      }),
      this.prisma.user.count({
        where: {
          tenantId: normalizedTenantId,
          role: UserRole.TECH,
          isActive: true,
        },
      }),
      this.prisma.user.count({
        where: {
          tenantId: normalizedTenantId,
          role: UserRole.SUPERVISOR,
          isActive: true,
        },
      }),
      projectStatsPromise,
    ]);

    if (!tenant) {
      throw new NotFoundException('No se encontró la empresa solicitada.');
    }

    const currentPlanCode = subscription?.planCode
      ? toBillingPlanCode(subscription.planCode)
      : null;

    const status = computeSubscriptionExpiryStatus({
      planCode: currentPlanCode,
      status: subscription?.status ?? null,
      expiresAt: subscription?.currentPeriodEnd ?? null,
    });

    const plans: PlanEligibilityItemDto[] = PLAN_ORDER.map((code) => {
      const config = getPlanConfig(code);
      const catalogPlan = Plan.fromCode(code);
      const evaluation = this.evaluateEligibility({
        currentPlanCode,
        targetPlanCode: code,
        activeTechniciansCount,
        storageUsedBytes: tenant.storageUsedBytes,
      });

      return {
        planCode: code,
        code,
        name: resolvePlanDisplayName(code) ?? config.displayName,
        tierOrder: config.tierOrder,
        monthlyPriceUsd: PLAN_USD_PRICE[code],
        amountInCents: catalogPlan.price.amountInCents,
        currency: catalogPlan.price.currency,
        storageBaseGb: config.storageBaseGb,
        storageLimitBytes: config.storageLimitBytes,
        maxTechnicians: config.limits.maxTechnicians,
        limits: { ...config.limits },
        benefits: config.benefits.map((b) => ({ ...b })),
        gainedBenefits: evaluation.gainedBenefits,
        keptBenefits: evaluation.keptBenefits,
        lostBenefits: evaluation.lostBenefits,
        isCurrentPlan: currentPlanCode === code,
        isDowngrade: evaluation.isDowngrade,
        eligible: evaluation.eligible,
        reasons: evaluation.reasons,
      };
    });

    const storageSettings = this.storageSettingsService
      ? await this.storageSettingsService.getSettings(normalizedTenantId)
      : { ...DEFAULT_STORAGE_SETTINGS };

    return {
      subscription: status,
      usage: {
        projects: projectStats.projects,
        activeTechnicians: activeTechniciansCount,
        activeSupervisors: activeSupervisorsCount,
        evidencesThisMonth: projectStats.evidencesThisMonth,
        storageUsedBytes: Number(tenant.storageUsedBytes),
        storageLimitBytes: Number(tenant.storageLimitBytes),
        storageSavedBytes: Number(tenant.storageSavedBytes ?? BigInt(0)),
        storageOriginalBytes: Number(tenant.storageOriginalBytes ?? BigInt(0)),
      },
      storageSettings,
      plans,
    };
  }

  async createPlanChangeCheckout(
    tenantId: string,
    targetPlanCode: BillingPlanCode,
  ): Promise<PlanChangeResultDto> {
    const normalizedTenantId = tenantId.trim();
    const validation = await this.validatePlanChange(
      normalizedTenantId,
      targetPlanCode,
    );

    if (!validation.eligible) {
      throw new ConflictException({
        code: 'DOWNGRADE_LIMIT_EXCEEDED',
        targetPlan: targetPlanCode,
        reasons: validation.reasons,
        gainedBenefits: validation.gainedBenefits,
        lostBenefits: validation.lostBenefits,
        message:
          validation.reasons[0]?.message ??
          'Tu uso actual excede los límites del plan seleccionado.',
      });
    }

    const plan = Plan.fromCode(targetPlanCode);
    const reference = `FT-REN-${Date.now()}-${randomBytes(4).toString('hex').toUpperCase()}`;

    const checkout = this.paymentGateway.createCheckoutPayload({
      reference,
      amountInCents: plan.price.amountInCents,
      currency: plan.price.currency,
    });

    await this.prisma.paymentTransaction.create({
      data: {
        reference,
        tenantId: normalizedTenantId,
        amountCents: plan.price.amountInCents,
        currency: plan.price.currency,
        status: PaymentStatus.PENDING,
      },
    });

    return {
      eligible: true,
      targetPlan: targetPlanCode,
      targetPlanName: plan.name,
      isDowngrade: validation.isDowngrade,
      gainedBenefits: validation.gainedBenefits,
      keptBenefits: validation.keptBenefits,
      lostBenefits: validation.lostBenefits,
      checkout,
    };
  }

  private evaluateEligibility(params: {
    readonly currentPlanCode: BillingPlanCode | null;
    readonly targetPlanCode: BillingPlanCode;
    readonly activeTechniciansCount: number;
    readonly storageUsedBytes: bigint;
  }): PlanChangeValidationDto {
    const targetConfig = getPlanConfig(params.targetPlanCode);
    const currentTier = params.currentPlanCode
      ? getPlanConfig(params.currentPlanCode).tierOrder
      : 0;
    const isDowngrade =
      params.currentPlanCode !== null && targetConfig.tierOrder < currentTier;

    const reasons: DowngradeBlockReason[] = [];

    const techLimit = targetConfig.limits.maxTechnicians;
    if (techLimit !== null && params.activeTechniciansCount > techLimit) {
      const excess = params.activeTechniciansCount - techLimit;
      reasons.push({
        type: 'TECHNICIANS',
        current: params.activeTechniciansCount,
        limit: techLimit,
        excess,
        message: `Tienes ${params.activeTechniciansCount} técnicos activos y el plan seleccionado solo permite ${techLimit}. Desactiva o elimina ${excess} ${excess === 1 ? 'técnico' : 'técnicos'} para poder cambiar de plan.`,
      });
    }

    const storageLimitBigInt = BigInt(targetConfig.storageLimitBytes);
    if (params.storageUsedBytes > storageLimitBigInt) {
      const excessBytes = Number(params.storageUsedBytes - storageLimitBigInt);
      reasons.push({
        type: 'STORAGE',
        currentBytes: Number(params.storageUsedBytes),
        limitBytes: targetConfig.storageLimitBytes,
        excessBytes,
        message: `Estás usando ${formatBytesHuman(params.storageUsedBytes)} de almacenamiento y el plan seleccionado solo permite ${formatBytesHuman(storageLimitBigInt)}. Libera ${formatBytesHuman(excessBytes)} en Actas y Firmas/evidencias antes de bajar de plan.`,
      });
    }

    const diff = computePlanBenefitDiff(
      params.currentPlanCode,
      params.targetPlanCode,
    );

    return {
      targetPlan: params.targetPlanCode,
      targetPlanName:
        resolvePlanDisplayName(params.targetPlanCode) ??
        targetConfig.displayName,
      isDowngrade,
      eligible: reasons.length === 0,
      reasons,
      gainedBenefits: diff.gainedBenefits,
      keptBenefits: diff.keptBenefits,
      lostBenefits: diff.lostBenefits,
      activeTechniciansCount: params.activeTechniciansCount,
      storageUsedBytes: Number(params.storageUsedBytes),
    };
  }
}
