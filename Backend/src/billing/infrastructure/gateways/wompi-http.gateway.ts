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
    readonly status_message?: string | null;
    readonly amount_in_cents?: number;
    readonly currency?: string;
    readonly payment_method_type?: string | null;
  };
}

const WOMPI_WEB_CHECKOUT_URL = 'https://checkout.wompi.co/p/';
const DEFAULT_PUBLIC_FRONTEND_URL = 'https://fieldtasker.onrender.com';
const PAYMENT_RESULT_PATH = '/pago/exito';
const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  '0.0.0.0',
]);

function stripWrappingQuotes(value: string | undefined): string {
  if (!value) {
    return '';
  }
  return value.trim().replace(/^["']|["']$/g, '').trim();
}

function normalizePublicHttpsUrl(rawUrl: string): URL | null {
  const cleaned = stripWrappingQuotes(rawUrl);
  if (!cleaned || /\s/.test(cleaned)) {
    return null;
  }

  try {
    const parsed = new URL(cleaned);
    const hostname = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== 'https:' ||
      LOCAL_HOSTNAMES.has(hostname) ||
      !hostname.includes('.')
    ) {
      return null;
    }

    const collapsedPath = parsed.pathname.replace(/\/{2,}/g, '/');
    parsed.pathname =
      collapsedPath.length > 1
        ? collapsedPath.replace(/\/+$/, '')
        : collapsedPath;
    return parsed;
  } catch {
    return null;
  }
}

@Injectable()
export class WompiHttpGateway implements PaymentGatewayPort {
  constructor(private readonly signatureVerifier: WompiSignatureVerifier) {}

  createCheckoutPayload(input: CheckoutSignatureInput): CheckoutGatewayPayload {
    const publicKey = this.requireEnv('WOMPI_PUBLIC_KEY');
    const integritySecret = this.requireEnv('WOMPI_INTEGRITY_SECRET');
    const redirectUrl = this.resolveRedirectUrl();

    const signature = this.signatureVerifier.generateIntegritySignature(
      input.reference,
      input.amountInCents,
      input.currency,
      integritySecret,
    );

    const checkoutUrl =
      `${WOMPI_WEB_CHECKOUT_URL}` +
      `?public-key=${encodeURIComponent(publicKey)}` +
      `&currency=${encodeURIComponent(input.currency)}` +
      `&amount-in-cents=${input.amountInCents}` +
      `&reference=${encodeURIComponent(input.reference)}` +
      `&signature:integrity=${encodeURIComponent(signature)}` +
      `&redirect-url=${encodeURIComponent(redirectUrl)}`;

    return {
      publicKey,
      reference: input.reference,
      amountInCents: input.amountInCents,
      currency: input.currency,
      signature,
      redirectUrl,
      checkoutUrl,
    };
  }

  verifyWebhookSignature(input: WebhookSignatureVerificationInput): boolean {
    const eventsSecret = stripWrappingQuotes(process.env['WOMPI_EVENTS_SECRET']);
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
      stripWrappingQuotes(process.env['WOMPI_BASE_URL']) ||
      'https://sandbox.wompi.co/v1'
    ).replace(/\/+$/, '');
    const privateKey = stripWrappingQuotes(process.env['WOMPI_PRIVATE_KEY']);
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
      statusMessage: tx.status_message ?? null,
    };
  }

  resolveRedirectUrl(): string {
    const explicitRedirectRaw = stripWrappingQuotes(
      process.env['WOMPI_REDIRECT_URL'],
    );
    if (explicitRedirectRaw) {
      const validated = normalizePublicHttpsUrl(explicitRedirectRaw);
      if (!validated) {
        throw new ServiceUnavailableException(
          'WOMPI_REDIRECT_URL debe ser una URL pública válida con https:// (sin localhost ni espacios).',
        );
      }
      return validated.toString();
    }

    const candidateBases = [
      ...(process.env['FRONTEND_URL'] ?? '').split(','),
      ...(process.env['APP_FRONTEND_URL'] ?? '').split(','),
    ];

    for (const candidate of candidateBases) {
      const parsedBase = normalizePublicHttpsUrl(candidate);
      if (parsedBase) {
        return this.joinPath(parsedBase, PAYMENT_RESULT_PATH);
      }
    }

    const fallbackBase = new URL(DEFAULT_PUBLIC_FRONTEND_URL);
    return this.joinPath(fallbackBase, PAYMENT_RESULT_PATH);
  }

  private joinPath(baseUrl: URL, pathSegment: string): string {
    const basePath =
      baseUrl.pathname === '/' ? '' : baseUrl.pathname.replace(/\/+$/, '');
    const normalizedSegment = `/${pathSegment.replace(/^\/+|\/+$/g, '')}`;
    const combinedPath = `${basePath}${normalizedSegment}`.replace(
      /\/{2,}/g,
      '/',
    );
    const result = new URL(baseUrl.origin);
    result.pathname = combinedPath;
    return result.toString();
  }

  private requireEnv(key: string): string {
    const value = stripWrappingQuotes(process.env[key]);
    if (!value) {
      throw new ServiceUnavailableException(
        `La pasarela de pagos Wompi no está configurada: falta la variable de entorno ${key}.`,
      );
    }
    return value;
  }
}
