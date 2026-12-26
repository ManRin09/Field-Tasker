import type { PendingSignupStatus } from '../../domain/entities/pending-signup.entity.js';

export interface CheckoutIntentResponseDto {
  readonly publicKey: string;
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly signature: string;
  readonly redirectUrl: string;
  readonly checkoutUrl?: string;
}

export interface CheckoutStatusResponseDto {
  readonly reference: string;
  readonly status: PendingSignupStatus;
  readonly planCode: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly expiresAt: string;
  readonly activated: boolean;
  readonly tenantId: string | null;
  readonly userId: string | null;
  readonly transactionId: string | null;
  readonly failureReason: string | null;
}

export interface ProcessWompiWebhookInputDto {
  readonly payload: Record<string, unknown>;
  readonly headerChecksum?: string;
}

export interface ProcessWompiWebhookResultDto {
  readonly received: true;
  readonly duplicated: boolean;
  readonly action: 'ACTIVATED' | 'MARKED_FAILED' | 'MARKED_EXPIRED' | 'IGNORED';
  readonly reference: string | null;
  readonly status: string;
}
