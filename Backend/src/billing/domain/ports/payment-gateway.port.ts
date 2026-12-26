export const PAYMENT_GATEWAY_PORT = Symbol('PAYMENT_GATEWAY_PORT');

export interface CheckoutSignatureInput {
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: string;
}

export interface CheckoutGatewayPayload {
  readonly publicKey: string;
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly signature: string;
  readonly redirectUrl: string;
  readonly checkoutUrl?: string;
}

export interface WebhookSignatureVerificationInput {
  readonly payload: Record<string, unknown>;
  readonly headerChecksum?: string;
}

export interface GatewayTransactionInfo {
  readonly id: string;
  readonly reference: string;
  readonly status: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly paymentMethodType: string | null;
  readonly statusMessage?: string | null;
}

export interface PaymentGatewayPort {
  createCheckoutPayload(input: CheckoutSignatureInput): CheckoutGatewayPayload;
  verifyWebhookSignature(input: WebhookSignatureVerificationInput): boolean;
  fetchTransactionById(
    transactionId: string,
  ): Promise<GatewayTransactionInfo | null>;
}
