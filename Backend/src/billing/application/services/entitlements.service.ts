import {
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  forwardRef,
} from '@nestjs/common';
import {
  ProjectMemberStatus,
  SubscriptionStatus,
  UserRole,
} from '@prisma/client';
import {
  PROJECTS_REPOSITORY_PORT,
  type ProjectsRepositoryPort,
} from '../../../projects/domain/ports/projects.repository.port.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  type BillingPlanCode,
  getPlanConfig,
  isUnlimitedLimit,
  type NumericLimitKey,
  type PlanFeatureFlags,
  type PlanFeatureKey,
  type PlanNumericLimits,
  toBillingPlanCode,
} from '../../domain/constants/plan-limits.js';

export type MemberEntitlementRole = 'SUPERVISOR' | 'TECH' | 'TECHNICIAN';

export interface TenantEntitlementUsage {
  readonly projects: number;
  readonly supervisors: number;
  readonly technicians: number;
  readonly evidencesThisMonth: number;
}

export interface TenantEntitlementsDto {
  readonly plan: BillingPlanCode;
  readonly planName: string;
  readonly status: SubscriptionStatus | 'INACTIVE';
  readonly projectId?: string | null;
  readonly limits: PlanNumericLimits;
  readonly usage: TenantEntitlementUsage;
  readonly features: PlanFeatureFlags;
}

const LIMIT_MESSAGES: Readonly<Record<NumericLimitKey, string>> = {
  maxProjects:
    'Has alcanzado el límite máximo de proyectos incluidos en tu plan actual. Actualiza tu plan para crear más proyectos.',
  maxSupervisors:
    'Has alcanzado el límite máximo de supervisores aprobados en este proyecto para tu plan actual. Actualiza tu plan para sumar más supervisores a este proyecto.',
  maxTechnicians:
    'Has alcanzado el límite máximo de técnicos aprobados en este proyecto para tu plan actual. Las cuentas de técnico no pagan; actualiza el plan de la empresa para sumar más técnicos a este proyecto.',
  maxEvidencesPerMonth:
    'Has alcanzado el límite mensual de evidencias de tu plan actual. Actualiza tu plan para continuar subiendo evidencias este mes.',
};

const FEATURE_MESSAGES: Readonly<Record<PlanFeatureKey, string>> = {
  canExportPdf:
    'La exportación de actas en PDF no está disponible en tu plan actual. Actualiza tu plan para habilitarla.',
  canUseQrCheckIn:
    'El acceso e invitación de cuadrillas por código QR no está incluido en tu plan actual. Actualiza al plan PRO o PRO PLUS.',
  canConnectGoogleDrive:
    'La integración con Google Drive no está incluida en tu plan actual. Actualiza al plan PRO o PRO PLUS.',
  customBranding:
    'La personalización de marca blanca está disponible únicamente en el plan PRO PLUS.',
};

@Injectable()
export class EntitlementsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(forwardRef(() => PROJECTS_REPOSITORY_PORT))
    private readonly projectsRepository?: ProjectsRepositoryPort,
  ) {}

  async getTenantEntitlements(
    tenantId: string,
    projectId?: string,
  ): Promise<TenantEntitlementsDto> {
    const normalizedTenantId = tenantId.trim();
    const normalizedProjectId = projectId?.trim() || null;

    const [subscription, supervisorCount, technicianCount, projectStats] =
      await Promise.all([
        this.prisma.subscription.findUnique({
          where: { tenantId: normalizedTenantId },
          select: { planCode: true, status: true },
        }),
        normalizedProjectId
          ? this.countProjectMembersByRole(
              normalizedTenantId,
              normalizedProjectId,
              UserRole.SUPERVISOR,
            )
          : Promise.resolve(0),
        normalizedProjectId
          ? this.countProjectMembersByRole(
              normalizedTenantId,
              normalizedProjectId,
              UserRole.TECH,
            )
          : Promise.resolve(0),
        this.projectsRepository?.getTenantUsageStats
          ? this.projectsRepository.getTenantUsageStats(normalizedTenantId)
          : Promise.resolve({ projects: 0, evidencesThisMonth: 0 }),
      ]);

    const planCode: BillingPlanCode = toBillingPlanCode(subscription?.planCode);
    const planConfig = getPlanConfig(planCode);
    const status: SubscriptionStatus | 'INACTIVE' =
      subscription?.status ?? 'INACTIVE';

    return {
      plan: planConfig.code,
      planName: planConfig.displayName,
      status,
      projectId: normalizedProjectId,
      limits: { ...planConfig.limits },
      usage: {
        projects: projectStats.projects,
        supervisors: supervisorCount,
        technicians: technicianCount,
        evidencesThisMonth: projectStats.evidencesThisMonth,
      },
      features: { ...planConfig.features },
    };
  }

  private async countProjectMembersByRole(
    tenantId: string,
    projectId: string,
    role: UserRole,
  ): Promise<number> {
    const normalizedProjectId = projectId.trim();
    return this.prisma.projectMember.count({
      where: {
        status: ProjectMemberStatus.APPROVED,
        isActive: true,
        project: {
          tenantId,
          OR: [{ id: normalizedProjectId }, { code: normalizedProjectId }],
        },
        user: {
          role,
          isActive: true,
        },
      },
    });
  }

  async assertCanCreateProject(tenantId: string): Promise<void> {
    const entitlements = await this.getTenantEntitlements(tenantId);
    this.assertActiveSubscription(entitlements);

    const limit = entitlements.limits.maxProjects;
    if (!isUnlimitedLimit(limit) && entitlements.usage.projects >= limit!) {
      throw new ForbiddenException({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxProjects' satisfies NumericLimitKey,
        message: LIMIT_MESSAGES.maxProjects,
      });
    }
  }

  async assertCanAddMember(
    tenantId: string,
    role: MemberEntitlementRole,
    projectId?: string,
  ): Promise<void> {
    const normalizedRole = role.trim().toUpperCase();
    const normalizedProjectId = projectId?.trim() || undefined;
    const entitlements = await this.getTenantEntitlements(
      tenantId,
      normalizedProjectId,
    );
    this.assertActiveSubscription(entitlements);

    // Technician and supervisor caps are enforced strictly per project (APPROVED members only).
    if (!normalizedProjectId) {
      return;
    }

    if (normalizedRole === 'SUPERVISOR') {
      const limit = entitlements.limits.maxSupervisors;
      if (
        !isUnlimitedLimit(limit) &&
        entitlements.usage.supervisors >= limit!
      ) {
        throw new ForbiddenException({
          code: 'PLAN_LIMIT_REACHED',
          limit: 'maxSupervisors' satisfies NumericLimitKey,
          message: LIMIT_MESSAGES.maxSupervisors,
        });
      }
      return;
    }

    if (normalizedRole === 'TECH' || normalizedRole === 'TECHNICIAN') {
      const limit = entitlements.limits.maxTechnicians;
      if (
        !isUnlimitedLimit(limit) &&
        entitlements.usage.technicians >= limit!
      ) {
        throw new ForbiddenException({
          code: 'PLAN_LIMIT_REACHED',
          limit: 'maxTechnicians' satisfies NumericLimitKey,
          message: LIMIT_MESSAGES.maxTechnicians,
        });
      }
    }
  }

  async assertCanUploadEvidence(tenantId: string): Promise<void> {
    const entitlements = await this.getTenantEntitlements(tenantId);
    this.assertActiveSubscription(entitlements);

    const limit = entitlements.limits.maxEvidencesPerMonth;
    if (
      !isUnlimitedLimit(limit) &&
      entitlements.usage.evidencesThisMonth >= limit!
    ) {
      throw new ForbiddenException({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxEvidencesPerMonth' satisfies NumericLimitKey,
        message: LIMIT_MESSAGES.maxEvidencesPerMonth,
      });
    }
  }

  async assertFeatureEnabled(
    tenantId: string,
    feature: PlanFeatureKey,
  ): Promise<void> {
    const entitlements = await this.getTenantEntitlements(tenantId);
    this.assertActiveSubscription(entitlements);

    if (!entitlements.features[feature]) {
      throw new ForbiddenException({
        code: 'FEATURE_NOT_AVAILABLE',
        feature,
        message: FEATURE_MESSAGES[feature],
      });
    }
  }

  async assertCanGenerateQr(tenantId: string): Promise<void> {
    const entitlements = await this.getTenantEntitlements(tenantId);

    if (entitlements.status !== SubscriptionStatus.ACTIVE) {
      throw new ForbiddenException({
        code: 'PLAN_QR_NOT_ALLOWED',
        feature: 'canUseQrCheckIn' satisfies PlanFeatureKey,
        message:
          'La suscripción de la empresa no está activa para generar o descargar códigos QR.',
      });
    }

    if (!entitlements.features.canUseQrCheckIn) {
      throw new ForbiddenException({
        code: 'PLAN_QR_NOT_ALLOWED',
        feature: 'canUseQrCheckIn' satisfies PlanFeatureKey,
        message:
          'La generación y descarga de códigos QR está disponible únicamente en los planes PRO y PRO PLUS. Tu plan actual permite generar códigos alfanuméricos de invitación.',
      });
    }
  }

  private assertActiveSubscription(entitlements: TenantEntitlementsDto): void {
    if (entitlements.status !== SubscriptionStatus.ACTIVE) {
      throw new ForbiddenException({
        code: 'FEATURE_NOT_AVAILABLE',
        message:
          'La suscripción de la empresa no está activa. Regulariza el plan para continuar operando.',
      });
    }
  }
}
