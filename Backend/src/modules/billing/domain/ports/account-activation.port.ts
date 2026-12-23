import type { PendingSignup } from '../entities/pending-signup.entity.js';
import type { Plan } from '../entities/plan.entity.js';

export const ACCOUNT_ACTIVATION_PORT = Symbol('ACCOUNT_ACTIVATION_PORT');

export interface ApprovedPaymentRecordInput {
  readonly providerTransactionId: string;
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly paymentMethodType: string | null;
  readonly rawPayload: Record<string, unknown>;
}

export interface ActivationWebhookEventInput {
  readonly eventId: string;
  readonly provider: string;
  readonly eventType: string;
  readonly reference: string;
  readonly status: string;
  readonly payload: Record<string, unknown>;
}

export interface ActivateAccountCommand {
  readonly pendingSignup: PendingSignup;
  readonly plan: Plan;
  readonly payment: ApprovedPaymentRecordInput;
  readonly webhookEvent: ActivationWebhookEventInput;
  readonly activatedAt?: Date;
}

export interface ActivatedAccountResult {
  readonly tenantId: string;
  readonly userId: string;
  readonly subscriptionId: string;
  readonly paymentTransactionId: string;
  readonly pendingSignupId: string;
  readonly alreadyCompleted: boolean;
}

export interface AccountActivationPort {
  activateFromApprovedPayment(
    command: ActivateAccountCommand,
  ): Promise<ActivatedAccountResult>;
}
