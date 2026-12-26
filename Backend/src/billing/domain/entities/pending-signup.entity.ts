import type { CurrencyCode } from '../value-objects/money.vo.js';
import type { PlanCode } from './plan.entity.js';

export type PendingSignupStatus =
  | 'PENDING_PAYMENT'
  | 'COMPLETED'
  | 'FAILED'
  | 'EXPIRED';

export class EmailAlreadyRegisteredError extends Error {
  constructor(email: string) {
    super(`El correo "${email}" ya pertenece a una cuenta activa.`);
    this.name = 'EmailAlreadyRegisteredError';
  }
}

export class PendingSignupReferenceConflictError extends Error {
  constructor(reference: string) {
    super(
      `Ya existe una intención de pago registrada con la referencia "${reference}".`,
    );
    this.name = 'PendingSignupReferenceConflictError';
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
  readonly city: string | null;
  readonly country: string | null;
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
  readonly wompiTransactionId?: string | null;
  readonly createdAt?: Date;
  readonly updatedAt?: Date;
}

export interface CreatePendingSignupInput {
  readonly reference: string;
  readonly companyName: string;
  readonly adminName: string;
  readonly email: string;
  readonly phone: string;
  readonly city?: string | null;
  readonly country?: string | null;
  readonly location?: string | null;
  readonly passwordHash: string;
  readonly planCode: PlanCode;
  readonly amountInCents: number;
  readonly currency: CurrencyCode;
  readonly now?: Date;
  readonly ttlMinutes?: number;
}

const DEFAULT_EXPIRATION_MINUTES = 60;

export function resolveCityAndCountry(input: {
  readonly city?: string | null;
  readonly country?: string | null;
  readonly location?: string | null;
}): {
  readonly city: string | null;
  readonly country: string | null;
  readonly location: string | null;
} {
  const explicitCity = input.city?.trim() || null;
  const explicitCountry = input.country?.trim() || null;

  let fallbackCity: string | null = null;
  let fallbackCountry: string | null = null;

  const trimmedLocation = input.location?.trim() || '';
  if (trimmedLocation.length > 0) {
    const parts = trimmedLocation
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    if (parts.length >= 2) {
      fallbackCity = parts[0] ?? null;
      fallbackCountry = parts.slice(1).join(', ') || null;
    } else if (parts.length === 1) {
      fallbackCity = parts[0] ?? null;
    }
  }

  const city = explicitCity ?? fallbackCity;
  const country = explicitCountry ?? fallbackCountry;
  const combinedParts = [city, country].filter((part): part is string =>
    Boolean(part && part.trim()),
  );
  const location =
    combinedParts.length > 0
      ? combinedParts.join(', ')
      : trimmedLocation || null;

  return { city, country, location };
}

export class PendingSignup {
  public readonly id?: string;
  public readonly reference: string;
  public readonly companyName: string;
  public readonly adminName: string;
  public readonly email: string;
  public readonly phone: string;
  public readonly city: string | null;
  public readonly country: string | null;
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
  public readonly wompiTransactionId: string | null;
  public readonly createdAt?: Date;
  public readonly updatedAt?: Date;

  private constructor(props: PendingSignupProps) {
    this.id = props.id;
    this.reference = props.reference;
    this.companyName = props.companyName;
    this.adminName = props.adminName;
    this.email = props.email;
    this.phone = props.phone;
    this.city = props.city;
    this.country = props.country;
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
    this.wompiTransactionId = props.wompiTransactionId ?? null;
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  static createNew(input: CreatePendingSignupInput): PendingSignup {
    const now = input.now ?? new Date();
    const ttlMinutes = input.ttlMinutes ?? DEFAULT_EXPIRATION_MINUTES;
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);
    const { city, country, location } = resolveCityAndCountry({
      city: input.city,
      country: input.country,
      location: input.location,
    });

    return new PendingSignup({
      reference: input.reference,
      companyName: input.companyName.trim(),
      adminName: input.adminName.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone.trim(),
      city,
      country,
      location,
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
