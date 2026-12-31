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
import { finalize } from 'rxjs';
import { ApiRequestError, type DowngradeBlockReason } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import {
  formatStorageBytes,
  type PlanEligibilityItem,
  type SubscriptionOverview,
} from '../../models/billing-subscription.model';
import type { BillingPlanCode } from '../../models/entitlements.model';
import { formatSubscriptionExpiryDate } from '../../models/subscription-status.model';
import { BillingService } from '../../services/billing.service';

@Component({
  selector: 'app-billing-subscription-view',
  imports: [RouterLink],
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

  protected readonly isExpired = computed(() => {
    const data = this.overview();
    return Boolean(data?.subscription.isExpired || this.expiredReasonParam());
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
