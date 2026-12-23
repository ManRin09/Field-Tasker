import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.config';
import { ApiRequestError } from '../core/models/auth.model';
import {
  CheckoutIntentResponse,
  CheckoutStatusResponse,
  CreateCheckoutIntentRequest,
} from '../models/billing-checkout.model';

const WOMPI_WEB_CHECKOUT_URL = 'https://checkout.wompi.co/p/';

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
    return this.http.get<CheckoutStatusResponse>(
      `${this.apiBaseUrl}/billing/checkout-intents/${encodeURIComponent(reference)}/status`,
    );
  }

  buildWompiCheckoutUrl(intent: CheckoutIntentResponse): string {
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
    const checkoutUrl = this.buildWompiCheckoutUrl(intent);
    window.location.href = checkoutUrl;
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

    return {
      publicKey: candidate['publicKey'],
      reference: candidate['reference'],
      amountInCents: candidate['amountInCents'],
      currency: candidate['currency'],
      signature: candidate['signature'],
      redirectUrl: candidate['redirectUrl'],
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
