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
import { AuthHeaderComponent } from '../../../components/layout/auth-header/auth-header.component';
import { FooterComponent } from '../../../components/layout/footer/footer.component';
import { ApiRequestError } from '../../../core/models/auth.model';
import { CheckoutStatusResponse } from '../../../models/billing-checkout.model';
import { BillingService } from '../../../services/billing.service';

type PaymentViewState =
  | 'LOADING'
  | 'PENDING_PAYMENT'
  | 'COMPLETED'
  | 'FAILED'
  | 'EXPIRED'
  | 'MISSING_REFERENCE'
  | 'ERROR';

const POLL_INTERVAL_MS = 2500;
const MAX_POLL_ATTEMPTS = 12;
const LOGIN_REDIRECT_SECONDS = 5;

const PLAN_LABELS: Readonly<Record<string, string>> = {
  lite: 'Lite',
  basico: 'Lite',
  basic: 'Lite',
  pro: 'Pro',
  'pro-plus': 'Pro Plus',
  pro_plus: 'Pro Plus',
};

const PLAN_RETRY_SLUGS: Readonly<Record<string, string>> = {
  lite: 'lite',
  basico: 'lite',
  basic: 'lite',
  pro: 'pro',
  'pro-plus': 'pro-plus',
  pro_plus: 'pro-plus',
};

function sanitizeReferenceParam(raw: string | null): string {
  if (!raw) {
    return '';
  }
  return raw.split('?')[0]?.trim() ?? '';
}

@Component({
  selector: 'app-payment-result-view',
  imports: [RouterLink, AuthHeaderComponent, FooterComponent],
  templateUrl: './payment-result-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class PaymentResultViewComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly billingService = inject(BillingService);
  private readonly destroyRef = inject(DestroyRef);

  private pollTimerId: ReturnType<typeof setTimeout> | null = null;
  private redirectTimerId: ReturnType<typeof setInterval> | null = null;
  private pollAttempts = 0;

  protected readonly viewState = signal<PaymentViewState>('LOADING');
  protected readonly checkoutStatus = signal<CheckoutStatusResponse | null>(null);
  protected readonly activeReference = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly pollingExhausted = signal(false);
  protected readonly redirectCountdown = signal<number | null>(null);

  protected readonly formattedPlanName = computed(() => {
    const planCode = this.checkoutStatus()?.planCode;
    if (!planCode) {
      return 'Plan FieldTasker';
    }
    return PLAN_LABELS[planCode.trim().toLowerCase()] ?? planCode;
  });

  protected readonly retryPlanSlug = computed(() => {
    const planCode = this.checkoutStatus()?.planCode;
    if (!planCode) {
      return 'lite';
    }
    return PLAN_RETRY_SLUGS[planCode.trim().toLowerCase()] ?? 'lite';
  });

  protected readonly formattedAmount = computed(() => {
    const status = this.checkoutStatus();
    if (!status) {
      return null;
    }
    const wholeUnits = Math.round(status.amountInCents / 100);
    const formatted = new Intl.NumberFormat('es-CO', {
      maximumFractionDigits: 0,
    }).format(wholeUnits);
    return `$${formatted} ${status.currency}`;
  });

  protected readonly topBorderClass = computed(() => {
    switch (this.viewState()) {
      case 'COMPLETED':
        return 'border-t-emerald-500';
      case 'FAILED':
      case 'ERROR':
        return 'border-t-red-500';
      case 'EXPIRED':
      case 'MISSING_REFERENCE':
        return 'border-t-amber-500';
      default:
        return 'border-t-ft-info';
    }
  });

  protected readonly statusBadgeClass = computed(() => {
    switch (this.viewState()) {
      case 'COMPLETED':
        return 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10';
      case 'FAILED':
      case 'ERROR':
        return 'text-red-400 border-red-500/40 bg-red-500/10';
      case 'EXPIRED':
      case 'MISSING_REFERENCE':
        return 'text-amber-300 border-amber-500/40 bg-amber-500/10';
      default:
        return 'text-ft-info border-ft-info/40 bg-ft-info/10';
    }
  });

  protected readonly statusBadgeLabel = computed(() => {
    switch (this.viewState()) {
      case 'COMPLETED':
        return 'ACTIVO';
      case 'FAILED':
        return 'RECHAZADO';
      case 'EXPIRED':
        return 'EXPIRADO';
      case 'PENDING_PAYMENT':
      case 'LOADING':
        return 'VERIFICANDO';
      case 'MISSING_REFERENCE':
        return 'SIN REFERENCIA';
      case 'ERROR':
        return 'ERROR';
    }
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.clearPollTimer();
      this.clearRedirectTimer();
    });

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.clearPollTimer();
      this.clearRedirectTimer();
      this.pollAttempts = 0;
      this.pollingExhausted.set(false);
      this.errorMessage.set(null);
      this.redirectCountdown.set(null);

      const queryReference = sanitizeReferenceParam(params.get('reference') ?? params.get('ref'));
      const wompiTransactionId = (params.get('id') ?? '').trim();
      const storedReference = this.billingService.getLastCheckoutReference();

      if (queryReference) {
        this.activeReference.set(queryReference);
        this.fetchStatusByReference(queryReference);
        return;
      }

      if (wompiTransactionId) {
        this.fetchStatusByTransactionId(wompiTransactionId, storedReference);
        return;
      }

      if (storedReference) {
        this.activeReference.set(storedReference);
        this.fetchStatusByReference(storedReference);
        return;
      }

      this.viewState.set('MISSING_REFERENCE');
    });
  }

  protected goToLoginNow(): void {
    this.clearRedirectTimer();
    void this.router.navigate(['/auth/login']);
  }

  protected retryStatusCheck(): void {
    const reference = this.activeReference();
    if (!reference) {
      return;
    }

    this.clearPollTimer();
    this.clearRedirectTimer();
    this.pollAttempts = 0;
    this.pollingExhausted.set(false);
    this.errorMessage.set(null);
    this.viewState.set('LOADING');
    this.fetchStatusByReference(reference);
  }

  private fetchStatusByReference(reference: string): void {
    this.billingService
      .getCheckoutStatus(reference)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => this.handleStatusResponse(status),
        error: (error: unknown) => this.handleStatusError(error),
      });
  }

  private fetchStatusByTransactionId(
    transactionId: string,
    fallbackReference: string | null,
  ): void {
    this.viewState.set('LOADING');
    this.billingService
      .getCheckoutStatusByTransactionId(transactionId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (status) => {
          this.activeReference.set(status.reference);
          this.handleStatusResponse(status);
        },
        error: (error: unknown) => {
          if (fallbackReference) {
            this.activeReference.set(fallbackReference);
            this.fetchStatusByReference(fallbackReference);
            return;
          }
          this.handleStatusError(error);
        },
      });
  }

  private handleStatusResponse(status: CheckoutStatusResponse): void {
    this.checkoutStatus.set(status);
    this.activeReference.set(status.reference);

    if (status.status === 'COMPLETED') {
      this.clearPollTimer();
      this.pollingExhausted.set(false);
      this.billingService.clearLastCheckoutReference();
      this.viewState.set('COMPLETED');
      this.startLoginRedirectCountdown();
      return;
    }

    if (status.status === 'FAILED') {
      this.clearPollTimer();
      this.clearRedirectTimer();
      this.billingService.clearLastCheckoutReference();
      this.viewState.set('FAILED');
      return;
    }

    if (status.status === 'EXPIRED') {
      this.clearPollTimer();
      this.clearRedirectTimer();
      this.billingService.clearLastCheckoutReference();
      this.viewState.set('EXPIRED');
      return;
    }

    this.viewState.set('PENDING_PAYMENT');
    this.scheduleNextPoll(status.reference);
  }

  private startLoginRedirectCountdown(): void {
    this.clearRedirectTimer();
    this.redirectCountdown.set(LOGIN_REDIRECT_SECONDS);

    this.redirectTimerId = setInterval(() => {
      const remaining = (this.redirectCountdown() ?? 1) - 1;
      if (remaining <= 0) {
        this.clearRedirectTimer();
        this.redirectCountdown.set(0);
        void this.router.navigate(['/auth/login']);
        return;
      }
      this.redirectCountdown.set(remaining);
    }, 1000);
  }

  private scheduleNextPoll(reference: string): void {
    if (this.pollAttempts >= MAX_POLL_ATTEMPTS) {
      this.pollingExhausted.set(true);
      return;
    }

    this.pollAttempts += 1;
    this.clearPollTimer();
    this.pollTimerId = setTimeout(() => {
      this.fetchStatusByReference(reference);
    }, POLL_INTERVAL_MS);
  }

  private handleStatusError(error: unknown): void {
    this.clearPollTimer();
    this.clearRedirectTimer();
    this.viewState.set('ERROR');

    if (error instanceof ApiRequestError) {
      this.errorMessage.set(error.message);
      return;
    }

    if (error instanceof Error && error.message.trim().length > 0) {
      this.errorMessage.set(error.message);
      return;
    }

    this.errorMessage.set('No fue posible consultar el estado del pago en este momento.');
  }

  private clearPollTimer(): void {
    if (this.pollTimerId !== null) {
      clearTimeout(this.pollTimerId);
      this.pollTimerId = null;
    }
  }

  private clearRedirectTimer(): void {
    if (this.redirectTimerId !== null) {
      clearInterval(this.redirectTimerId);
      this.redirectTimerId = null;
    }
  }
}
