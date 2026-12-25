import type { PendingSignup } from '../entities/pending-signup.entity.js';

export const PENDING_SIGNUP_REPOSITORY_PORT = Symbol(
  'PENDING_SIGNUP_REPOSITORY_PORT',
);

export interface PendingSignupRepositoryPort {
  existsActiveUserByEmail(email: string): Promise<boolean>;
  create(signup: PendingSignup): Promise<PendingSignup>;
  findByReference(reference: string): Promise<PendingSignup | null>;
  markFailed(reference: string, reason: string): Promise<PendingSignup | null>;
}
