import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { StoragePolicySettingsComponent } from '../../components/storage/storage-policy-settings/storage-policy-settings.component';
import { finalize } from 'rxjs';
import { ApiRequestError, type DowngradeBlockReason } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import {
  formatStorageBytes,
  type PlanBenefit,
  type PlanEligibilityItem,
  type SubscriptionOverview,
} from '../../models/billing-subscription.model';
import { isUnlimited, type BillingPlanCode } from '../../models/entitlements.model';
import { formatSubscriptionExpiryDate } from '../../models/subscription-status.model';
import { BillingService } from '../../services/billing.service';

export type BillingWorkspaceTab = 'benefits' | 'compare';
export type QuotaAlertLevel = 'normal' | 'warning' | 'critical' | 'full' | 'unlimited';

interface QuotaMetricCard {
  readonly key: 'projects' | 'technicians' | 'supervisors' | 'evidences';
  readonly label: string;
  readonly subtitle: string;
  readonly used: number;
  readonly limit: number | null;
  readonly unlimited: boolean;
  readonly percent: number;
  readonly alertLevel: QuotaAlertLevel;
  readonly limitLabel: string;
  readonly displayText: string;
  readonly alertText: string | null;
  readonly testId: string;
  readonly valueTestId?: string;
}

interface StatusBadgeState {
  readonly label: string;
  readonly tone: 'active' | 'warning' | 'expired' | 'neutral';
}

function resolveQuotaAlertLevel(percent: number, unlimited: boolean): QuotaAlertLevel {
  if (unlimited) {
    return 'unlimited';
  }
  if (percent >= 100) {
    return 'full';
  }
  if (percent >= 95) {
    return 'critical';
  }
  if (percent >= 80) {
    return 'warning';
  }
  return 'normal';
}

function resolveQuotaAlertText(level: QuotaAlertLevel): string | null {
  switch (level) {
    case 'full':
      return 'Límite al 100%: amplía tu plan o libera cupo.';
    case 'critical':
      return 'Alerta crítica: ≥ 95% de capacidad usada.';
    case 'warning':
      return 'Advertencia: ≥ 80% de capacidad usada.';
    default:
      return null;
  }
}

function computeMeterPercent(used: number, limit: number | null): number {
  if (isUnlimited(limit) || !limit || limit <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((used / limit) * 100));
}

@Component({
  selector: 'app-billing-subscription-view',
  imports: [RouterLink, StoragePolicySettingsComponent],
  templateUrl: './billing-subscription-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class BillingSubscriptionViewComponent {
  private readonly billingService = inject(BillingService);
  private readonly authService = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly overview = signal<SubscriptionOverview | null>(null);
  protected readonly selectedPlanCode = signal<BillingPlanCode | null>(null);
  protected readonly submittingPlan = signal<BillingPlanCode | null>(null);
  protected readonly changeErrorMessage = signal<string | null>(null);
  protected readonly changeErrorReasons = signal<readonly DowngradeBlockReason[]>([]);
  protected readonly expiredReasonParam = signal(
    this.route.snapshot.queryParamMap.get('reason') === 'expired',
  );
  protected readonly activeTab = signal<BillingWorkspaceTab>(
    this.route.snapshot.queryParamMap.get('tab') === 'compare' ||
      this.route.snapshot.queryParamMap.get('reason') === 'expired'
      ? 'compare'
      : 'benefits',
  );

  protected readonly isExpired = computed(() => {
    const data = this.overview();
    return Boolean(data?.subscription.isExpired || this.expiredReasonParam());
  });

  protected readonly isExpiringSoon = computed(() => {
    const data = this.overview();
    return Boolean(!this.isExpired() && data?.subscription.isExpiringSoon);
  });

  protected readonly subscriptionStatusBadge = computed<StatusBadgeState>(() => {
    const sub = this.overview()?.subscription;
    if (this.isExpired()) {
      return { label: 'VENCIDA', tone: 'expired' };
    }
    if (sub?.isExpiringSoon) {
      return { label: 'POR VENCER', tone: 'warning' };
    }
    if (sub?.status === 'ACTIVE') {
      return { label: 'ACTIVA', tone: 'active' };
    }
    return { label: sub?.status ?? 'SIN PLAN', tone: 'neutral' };
  });

  protected readonly formattedExpiryDate = computed(() =>
    formatSubscriptionExpiryDate(this.overview()?.subscription.expiresAt ?? null),
  );

  protected readonly storagePercent = computed(() => {
    const usage = this.overview()?.usage;
    if (!usage || usage.storageLimitBytes <= 0) {
      return 0;
    }
    return Math.min(100, Math.round((usage.storageUsedBytes / usage.storageLimitBytes) * 100));
  });

  protected readonly storageAlertLevel = computed<'normal' | 'warning' | 'critical' | 'full'>(
    () => {
      const pct = this.storagePercent();
      if (pct >= 100) return 'full';
      if (pct >= 95) return 'critical';
      if (pct >= 80) return 'warning';
      return 'normal';
    },
  );

  protected readonly currentPlan = computed<PlanEligibilityItem | null>(() => {
    const plans = this.overview()?.plans ?? [];
    return plans.find((plan) => plan.isCurrentPlan) ?? null;
  });

  protected readonly currentIncludedBenefits = computed<readonly PlanBenefit[]>(() =>
    (this.currentPlan()?.benefits ?? []).filter((benefit) => benefit.included),
  );

  protected readonly currentExcludedBenefits = computed<readonly PlanBenefit[]>(() =>
    (this.currentPlan()?.benefits ?? []).filter((benefit) => !benefit.included),
  );

  protected readonly quotaMetrics = computed<readonly QuotaMetricCard[]>(() => {
    const data = this.overview();
    if (!data) {
      return [];
    }

    const plan = this.currentPlan();
    const usage = data.usage;

    const specs: Array<{
      key: QuotaMetricCard['key'];
      label: string;
      used: number;
      limit: number | null;
      subtitle: string;
      testId: string;
      valueTestId?: string;
    }> = [
      {
        key: 'projects',
        label: 'Proyectos',
        used: usage.projects ?? 0,
        limit: plan?.limits.maxProjects ?? null,
        subtitle: isUnlimited(plan?.limits.maxProjects)
          ? 'Proyectos ilimitados en tu empresa.'
          : 'Total de proyectos activos en tu empresa.',
        testId: 'billing-quota-projects',
      },
      {
        key: 'technicians',
        label: 'Técnicos',
        used: usage.activeTechnicians,
        limit: plan?.maxTechnicians ?? plan?.limits.maxTechnicians ?? null,
        subtitle: isUnlimited(plan?.maxTechnicians ?? plan?.limits.maxTechnicians)
          ? 'Técnicos activos ilimitados.'
          : 'Activos en tu empresa (límite del plan).',
        testId: 'billing-quota-technicians',
        valueTestId: 'billing-active-techs',
      },
      {
        key: 'supervisors',
        label: 'Supervisores',
        used: usage.activeSupervisors ?? 0,
        limit: plan?.limits.maxSupervisors ?? null,
        subtitle: isUnlimited(plan?.limits.maxSupervisors)
          ? 'Supervisores activos ilimitados.'
          : 'Cupo de supervisores según tu plan.',
        testId: 'billing-quota-supervisors',
      },
      {
        key: 'evidences',
        label: 'Evidencias / mes',
        used: usage.evidencesThisMonth ?? 0,
        limit: plan?.limits.maxEvidencesPerMonth ?? null,
        subtitle: isUnlimited(plan?.limits.maxEvidencesPerMonth)
          ? 'Carga mensual ilimitada.'
          : 'Fotos y soportes subidos este mes.',
        testId: 'billing-quota-evidences',
      },
    ];

    return specs.map((spec) => {
      const unlimited = isUnlimited(spec.limit);
      const percent = computeMeterPercent(spec.used, spec.limit);
      const alertLevel = resolveQuotaAlertLevel(percent, unlimited);
      const limitLabel = unlimited ? 'Ilimitado' : String(spec.limit);

      return {
        ...spec,
        unlimited,
        percent,
        alertLevel,
        limitLabel,
        displayText: `${spec.used} / ${limitLabel}`,
        alertText: resolveQuotaAlertText(alertLevel),
      };
    });
  });

  protected readonly comparedPlan = computed<PlanEligibilityItem | null>(() => {
    const plans = this.overview()?.plans ?? [];
    if (plans.length === 0) {
      return null;
    }
    const chosenCode = this.selectedPlanCode();
    return (
      plans.find((plan) => plan.planCode === chosenCode) ??
      plans.find((plan) => !plan.isCurrentPlan) ??
      plans[0]
    );
  });

  protected readonly formatStorageBytes = formatStorageBytes;

  constructor() {
    this.loadOverview();
  }

  protected loadOverview(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.billingService
      .getSubscriptionOverview()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (data) => {
          this.overview.set(data);
          if (data.subscription.isExpired) {
            this.activeTab.set('compare');
          }
          const defaultCompare =
            data.plans.find((plan) => !plan.isCurrentPlan)?.planCode ??
            data.plans[0]?.planCode ??
            null;
          this.selectedPlanCode.set(defaultCompare);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudo cargar el estado de tu suscripción.',
          );
        },
      });
  }

  protected setActiveTab(tab: BillingWorkspaceTab): void {
    this.activeTab.set(tab);
  }

  protected openCompareSection(): void {
    this.activeTab.set('compare');
    setTimeout(() => {
      if (typeof document !== 'undefined') {
        document
          .getElementById('planes-comparativa')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 0);
  }

  protected scrollToStorage(): void {
    if (typeof document !== 'undefined') {
      document
        .getElementById('seccion-almacenamiento')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  protected comparePlan(planCode: BillingPlanCode): void {
    this.selectedPlanCode.set(planCode);
  }

  protected selectPlan(plan: PlanEligibilityItem): void {
    this.selectedPlanCode.set(plan.planCode);
    if (!plan.eligible || this.submittingPlan() !== null) {
      return;
    }

    this.submittingPlan.set(plan.planCode);
    this.changeErrorMessage.set(null);
    this.changeErrorReasons.set([]);

    this.billingService
      .requestPlanChange(plan.planCode)
      .pipe(finalize(() => this.submittingPlan.set(null)))
      .subscribe({
        next: (result) => {
          this.billingService.redirectToWompiCheckout(result.checkout);
        },
        error: (error: unknown) => {
          if (error instanceof ApiRequestError) {
            this.changeErrorMessage.set(error.message);
            this.changeErrorReasons.set(error.reasons);
          } else {
            this.changeErrorMessage.set('No fue posible iniciar el cambio o renovación de plan.');
          }
        },
      });
  }

  protected actionLabelForPlan(plan: PlanEligibilityItem): string {
    if (this.submittingPlan() === plan.planCode) {
      return 'Redirigiendo a Wompi...';
    }
    if (plan.isCurrentPlan) {
      return this.isExpired() ? 'Renovar plan actual' : 'Renovar mes actual';
    }
    if (plan.isDowngrade) {
      return plan.eligible ? `Bajar a ${plan.name}` : 'Límites excedidos';
    }
    return `Cambiar a ${plan.name}`;
  }

  protected logout(): void {
    this.authService.logout().subscribe(() => {
      void this.router.navigate(['/auth/login']);
    });
  }
}
