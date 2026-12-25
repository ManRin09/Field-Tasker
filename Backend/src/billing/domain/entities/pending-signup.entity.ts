import type { CurrencyCode } from '../value-objects/money.vo.js';
import type { PlanCode } from './plan.entity.js';

export type PendingSignupStatus =
  'PENDING_PAYMENT' | 'COMPLETED' | 'FAILED' | 'EXPIRED';

export class EmailAlreadyRegisteredError extends Error {
  constructor(email: string) {
    super(`El correo "${email}" ya pertenece a una cuenta activa.`);
    this.name = 'EmailAlreadyRegisteredError';
  }
}

export class PendingSignupNotFoundError extends Error {
  constructor(reference: string) {
    super(
      `No se encontró una intención de pago para la referencia "${reference}".`,
    );
    this.name = 'PendingSignupNotFoundError';
  }
}

export class InvalidWebhookSignatureError extends Error {
  constructor() {
    super('La firma criptográfica del webhook de Wompi no es válida.');
    this.name = 'InvalidWebhookSignatureError';
  }
}

export interface PendingSignupProps {
  readonly id?: string;
  readonly reference: string;
  readonly companyName: string;
  readonly adminName: string;
  readonly email: string;
  readonly phone: string;
  readonly location: string | null;
  readonly passwordHash: string;
  readonly planCode: PlanCode;
  readonly amountInCents: number;
  readonly currency: CurrencyCode;
  readonly status: PendingSignupStatus;
  readonly expiresAt: Date;
  readonly failureReason: string | null;
  readonly tenantId: string | null;
  readonly userId: string | null;
  readonly createdAt?: Date;
  readonly updatedAt?: Date;
}

export interface CreatePendingSignupInput {
  readonly reference: string;
  readonly companyName: string;
  readonly adminName: string;
  readonly email: string;
  readonly phone: string;
  readonly location?: string | null;
  readonly passwordHash: string;
  readonly planCode: PlanCode;
  readonly amountInCents: number;
  readonly currency: CurrencyCode;
  readonly now?: Date;
  readonly ttlMinutes?: number;
}

const DEFAULT_EXPIRATION_MINUTES = 60;

export class PendingSignup {
  public readonly id?: string;
  public readonly reference: string;
  public readonly companyName: string;
  public readonly adminName: string;
  public readonly email: string;
  public readonly phone: string;
  public readonly location: string | null;
  public readonly passwordHash: string;
  public readonly planCode: PlanCode;
  public readonly amountInCents: number;
  public readonly currency: CurrencyCode;
  public readonly status: PendingSignupStatus;
  public readonly expiresAt: Date;
  public readonly failureReason: string | null;
  public readonly tenantId: string | null;
  public readonly userId: string | null;
  public readonly createdAt?: Date;
  public readonly updatedAt?: Date;

  private constructor(props: PendingSignupProps) {
    this.id = props.id;
    this.reference = props.reference;
    this.companyName = props.companyName;
    this.adminName = props.adminName;
    this.email = props.email;
    this.phone = props.phone;
    this.location = props.location;
    this.passwordHash = props.passwordHash;
    this.planCode = props.planCode;
    this.amountInCents = props.amountInCents;
    this.currency = props.currency;
    this.status = props.status;
    this.expiresAt = props.expiresAt;
    this.failureReason = props.failureReason;
    this.tenantId = props.tenantId;
    this.userId = props.userId;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  static createNew(input: CreatePendingSignupInput): PendingSignup {
    const now = input.now ?? new Date();
    const ttlMinutes = input.ttlMinutes ?? DEFAULT_EXPIRATION_MINUTES;
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

    return new PendingSignup({
      reference: input.reference,
      companyName: input.companyName.trim(),
      adminName: input.adminName.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone.trim(),
      location: input.location?.trim() || null,
      passwordHash: input.passwordHash,
      planCode: input.planCode,
      amountInCents: input.amountInCents,
      currency: input.currency,
      status: 'PENDING_PAYMENT',
      expiresAt,
      failureReason: null,
      tenantId: null,
      userId: null,
    });
  }

  static rehydrate(props: PendingSignupProps): PendingSignup {
    return new PendingSignup(props);
  }

  isExpired(now: Date = new Date()): boolean {
    return (
      this.status === 'PENDING_PAYMENT' &&
      this.expiresAt.getTime() <= now.getTime()
    );
  }

  resolveEffectiveStatus(now: Date = new Date()): PendingSignupStatus {
    if (this.isExpired(now)) {
      return 'EXPIRED';
    }
    return this.status;
  }
}
