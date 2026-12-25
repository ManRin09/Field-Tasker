import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type {
  CheckoutGatewayPayload,
  CheckoutSignatureInput,
  GatewayTransactionInfo,
  PaymentGatewayPort,
  WebhookSignatureVerificationInput,
} from '../../domain/ports/payment-gateway.port.js';
import { WompiSignatureVerifier } from './wompi-signature.verifier.js';

interface WompiTransactionApiResponse {
  readonly data?: {
    readonly id?: string;
    readonly reference?: string;
    readonly status?: string;
    readonly amount_in_cents?: number;
    readonly currency?: string;
    readonly payment_method_type?: string | null;
  };
}

@Injectable()
export class WompiHttpGateway implements PaymentGatewayPort {
  constructor(private readonly signatureVerifier: WompiSignatureVerifier) {}

  createCheckoutPayload(input: CheckoutSignatureInput): CheckoutGatewayPayload {
    const publicKey = this.requireEnv('WOMPI_PUBLIC_KEY');
    const integritySecret = this.requireEnv('WOMPI_INTEGRITY_SECRET');
    const frontendUrl = this.resolveFrontendUrl();

    const signature = this.signatureVerifier.generateIntegritySignature(
      input.reference,
      input.amountInCents,
      input.currency,
      integritySecret,
    );

    return {
      publicKey,
      reference: input.reference,
      amountInCents: input.amountInCents,
      currency: input.currency,
      signature,
      redirectUrl: `${frontendUrl}/pago/exito`,
    };
  }

  verifyWebhookSignature(input: WebhookSignatureVerificationInput): boolean {
    const eventsSecret = process.env['WOMPI_EVENTS_SECRET']?.trim() ?? '';
    return this.signatureVerifier.verifyWebhookEvent(
      input.payload,
      eventsSecret,
      input.headerChecksum,
    );
  }

  async fetchTransactionById(
    transactionId: string,
  ): Promise<GatewayTransactionInfo | null> {
    const baseUrl = (
      process.env['WOMPI_BASE_URL']?.trim() || 'https://sandbox.wompi.co/v1'
    ).replace(/\/+$/, '');
    const privateKey = process.env['WOMPI_PRIVATE_KEY']?.trim();
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (privateKey) {
      headers['Authorization'] = `Bearer ${privateKey}`;
    }

    const response = await fetch(
      `${baseUrl}/transactions/${encodeURIComponent(transactionId)}`,
      {
        method: 'GET',
        headers,
      },
    );

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new Error(
        `Wompi API respondió con estado ${response.status} al consultar transacción.`,
      );
    }

    const body = (await response.json()) as WompiTransactionApiResponse;
    const tx = body.data;
    if (
      !tx?.id ||
      !tx.reference ||
      !tx.status ||
      typeof tx.amount_in_cents !== 'number' ||
      !tx.currency
    ) {
      return null;
    }

    return {
      id: tx.id,
      reference: tx.reference,
      status: tx.status,
      amountInCents: tx.amount_in_cents,
      currency: tx.currency,
      paymentMethodType: tx.payment_method_type ?? null,
    };
  }

  private resolveFrontendUrl(): string {
    const raw =
      process.env['APP_FRONTEND_URL']
        ?.split(',')
        .map((url) => url.trim())
        .find((url) => url.length > 0) || 'http://localhost:4200';
    return raw.replace(/\/+$/, '');
  }

  private requireEnv(key: string): string {
    const value = process.env[key]?.trim();
    if (!value) {
      throw new ServiceUnavailableException(
        `La pasarela de pagos Wompi no está configurada: falta la variable de entorno ${key}.`,
      );
    }
    return value;
  }
}
