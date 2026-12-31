import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.config';
import { HANDLE_FORBIDDEN_INLINE } from '../core/interceptors/http-context.tokens';
import { ApiRequestError } from '../core/models/auth.model';
import {
  CheckoutIntentResponse,
  CheckoutStatusResponse,
  CreateCheckoutIntentRequest,
} from '../models/billing-checkout.model';
import type {
  PlanChangeCheckoutResponse,
  PlanChangeValidationResponse,
  SubscriptionOverview,
} from '../models/billing-subscription.model';
import type { BillingPlanCode } from '../models/entitlements.model';

const WOMPI_WEB_CHECKOUT_URL = 'https://checkout.wompi.co/p/';
const LAST_CHECKOUT_REFERENCE_KEY = 'fieldtasker_last_checkout_reference';

@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  createCheckoutIntent(payload: CreateCheckoutIntentRequest): Observable<CheckoutIntentResponse> {
    return this.http
      .post<unknown>(`${this.apiBaseUrl}/billing/checkout-intents`, payload)
      .pipe(map((raw) => this.extractValidCheckoutIntent(raw)));
  }

  getCheckoutStatus(reference: string): Observable<CheckoutStatusResponse> {
    return this.http
      .get<unknown>(
        `${this.apiBaseUrl}/billing/checkout-intents/${encodeURIComponent(reference)}/status`,
      )
      .pipe(map((raw) => this.extractValidCheckoutStatus(raw)));
  }

  getCheckoutStatusByTransactionId(transactionId: string): Observable<CheckoutStatusResponse> {
    return this.http
      .get<unknown>(
        `${this.apiBaseUrl}/billing/checkout-intents/by-transaction/${encodeURIComponent(transactionId)}`,
      )
      .pipe(map((raw) => this.extractValidCheckoutStatus(raw)));
  }

  getSubscriptionOverview(): Observable<SubscriptionOverview> {
    return this.http.get<SubscriptionOverview>(
      `${this.apiBaseUrl}/billing/subscription/overview`,
      { context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) },
    );
  }

  validatePlanChange(targetPlan: BillingPlanCode): Observable<PlanChangeValidationResponse> {
    return this.http.get<PlanChangeValidationResponse>(
      `${this.apiBaseUrl}/billing/plan-change/validate`,
      {
        params: new HttpParams().set('targetPlan', targetPlan),
        context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true),
      },
    );
  }

  requestPlanChange(targetPlan: BillingPlanCode): Observable<PlanChangeCheckoutResponse> {
    return this.http.post<PlanChangeCheckoutResponse>(
      `${this.apiBaseUrl}/billing/subscription/change-plan`,
      { targetPlan },
      { context: new HttpContext().set(HANDLE_FORBIDDEN_INLINE, true) },
    );
  }

  buildWompiCheckoutUrl(intent: CheckoutIntentResponse): string {
    if (
      typeof intent.checkoutUrl === 'string' &&
      intent.checkoutUrl.trim().startsWith('https://checkout.wompi.co/')
    ) {
      return intent.checkoutUrl.trim();
    }

    return (
      `${WOMPI_WEB_CHECKOUT_URL}` +
      `?public-key=${encodeURIComponent(intent.publicKey)}` +
      `&currency=${encodeURIComponent(intent.currency)}` +
      `&amount-in-cents=${intent.amountInCents}` +
      `&reference=${encodeURIComponent(intent.reference)}` +
      `&signature:integrity=${encodeURIComponent(intent.signature)}` +
      `&redirect-url=${encodeURIComponent(intent.redirectUrl)}`
    );
  }

  redirectToWompiCheckout(intent: CheckoutIntentResponse): void {
    this.saveLastCheckoutReference(intent.reference);
    const checkoutUrl = this.buildWompiCheckoutUrl(intent);
    window.location.href = checkoutUrl;
  }

  getLastCheckoutReference(): string | null {
    try {
      if (typeof sessionStorage === 'undefined') {
        return null;
      }
      const value = sessionStorage.getItem(LAST_CHECKOUT_REFERENCE_KEY)?.trim();
      return value && value.length > 0 ? value : null;
    } catch {
      return null;
    }
  }

  clearLastCheckoutReference(): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(LAST_CHECKOUT_REFERENCE_KEY);
      }
    } catch {
      // Ignore storage errors in restricted browser contexts.
    }
  }

  private saveLastCheckoutReference(reference: string): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(LAST_CHECKOUT_REFERENCE_KEY, reference.trim());
      }
    } catch {
      // Ignore storage errors in restricted browser contexts.
    }
  }

  private extractValidCheckoutIntent(raw: unknown): CheckoutIntentResponse {
    const candidate = this.unwrapEnvelopeIfNeeded(raw);

    if (
      !candidate ||
      typeof candidate['publicKey'] !== 'string' ||
      candidate['publicKey'].trim().length === 0 ||
      typeof candidate['reference'] !== 'string' ||
      candidate['reference'].trim().length === 0 ||
      typeof candidate['amountInCents'] !== 'number' ||
      !Number.isFinite(candidate['amountInCents']) ||
      typeof candidate['currency'] !== 'string' ||
      candidate['currency'].trim().length === 0 ||
      typeof candidate['signature'] !== 'string' ||
      candidate['signature'].trim().length === 0 ||
      typeof candidate['redirectUrl'] !== 'string' ||
      candidate['redirectUrl'].trim().length === 0
    ) {
      throw new ApiRequestError({
        statusCode: 500,
        message: 'La respuesta de la pasarela de pagos llegó incompleta.',
      });
    }

    const checkoutUrl =
      typeof candidate['checkoutUrl'] === 'string' &&
      candidate['checkoutUrl'].trim().length > 0
        ? candidate['checkoutUrl'].trim()
        : undefined;

    return {
      publicKey: candidate['publicKey'],
      reference: candidate['reference'],
      amountInCents: candidate['amountInCents'],
      currency: candidate['currency'],
      signature: candidate['signature'],
      redirectUrl: candidate['redirectUrl'],
      ...(checkoutUrl ? { checkoutUrl } : {}),
    };
  }

  private extractValidCheckoutStatus(raw: unknown): CheckoutStatusResponse {
    const candidate = this.unwrapEnvelopeIfNeeded(raw);

    if (
      !candidate ||
      typeof candidate['reference'] !== 'string' ||
      typeof candidate['status'] !== 'string' ||
      typeof candidate['planCode'] !== 'string' ||
      typeof candidate['amountInCents'] !== 'number' ||
      typeof candidate['currency'] !== 'string' ||
      typeof candidate['expiresAt'] !== 'string'
    ) {
      throw new ApiRequestError({
        statusCode: 500,
        message: 'No se pudo interpretar el estado del pago recibido.',
      });
    }

    return {
      reference: candidate['reference'],
      status: candidate['status'] as CheckoutStatusResponse['status'],
      planCode: candidate['planCode'],
      amountInCents: candidate['amountInCents'],
      currency: candidate['currency'],
      expiresAt: candidate['expiresAt'],
      activated: Boolean(candidate['activated']),
      tenantId: typeof candidate['tenantId'] === 'string' ? candidate['tenantId'] : null,
      userId: typeof candidate['userId'] === 'string' ? candidate['userId'] : null,
      transactionId:
        typeof candidate['transactionId'] === 'string' ? candidate['transactionId'] : null,
      failureReason:
        typeof candidate['failureReason'] === 'string' ? candidate['failureReason'] : null,
    };
  }

  private unwrapEnvelopeIfNeeded(raw: unknown): Record<string, unknown> | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return null;
    }

    const record = raw as Record<string, unknown>;
    if (
      record['success'] === true &&
      typeof record['data'] === 'object' &&
      record['data'] !== null
    ) {
      return record['data'] as Record<string, unknown>;
    }
    return record;
  }
}
