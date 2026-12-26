export type CheckoutPlanCode = 'BASIC' | 'PRO' | 'PRO_PLUS';

export interface CreateCheckoutIntentRequest {
  readonly companyName: string;
  readonly adminName: string;
  readonly email: string;
  readonly phone: string;
  readonly location?: string;
  readonly password: string;
  readonly planCode: CheckoutPlanCode;
}

export interface CheckoutIntentResponse {
  readonly publicKey: string;
  readonly reference: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly signature: string;
  readonly redirectUrl: string;
  readonly checkoutUrl?: string;
}

export interface CheckoutStatusResponse {
  readonly reference: string;
  readonly status: 'PENDING_PAYMENT' | 'COMPLETED' | 'FAILED' | 'EXPIRED';
  readonly planCode: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly expiresAt: string;
  readonly activated: boolean;
  readonly tenantId: string | null;
  readonly userId: string | null;
  readonly transactionId?: string | null;
  readonly failureReason: string | null;
}

export function normalizePlanCode(raw: string | null | undefined): CheckoutPlanCode {
  const normalized = (raw ?? '').trim().toUpperCase().replace(/-/g, '_');
  if (normalized === 'PRO') {
    return 'PRO';
  }
  if (normalized === 'PRO_PLUS') {
    return 'PRO_PLUS';
  }
  return 'BASIC';
}
