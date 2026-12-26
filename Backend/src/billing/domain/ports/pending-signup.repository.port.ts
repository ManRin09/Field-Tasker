import type { PendingSignup } from '../entities/pending-signup.entity.js';

export const PENDING_SIGNUP_REPOSITORY_PORT = Symbol(
  'PENDING_SIGNUP_REPOSITORY_PORT',
);

export type TerminalPaymentFailureStatus = 'DECLINED' | 'VOIDED' | 'ERROR';

export interface RecordPaymentFailureOptions {
  readonly wompiTransactionId?: string | null;
  readonly paymentStatus?: TerminalPaymentFailureStatus;
  readonly rawPayload?: Record<string, unknown> | null;
}

export interface PendingSignupRepositoryPort {
  existsActiveUserByEmail(email: string): Promise<boolean>;
  create(signup: PendingSignup): Promise<PendingSignup>;
  findByReference(reference: string): Promise<PendingSignup | null>;
  markFailed(
    reference: string,
    reason: string,
    options?: RecordPaymentFailureOptions,
  ): Promise<PendingSignup | null>;
  markExpired?(
    reference: string,
    options?: RecordPaymentFailureOptions,
  ): Promise<PendingSignup | null>;
}
