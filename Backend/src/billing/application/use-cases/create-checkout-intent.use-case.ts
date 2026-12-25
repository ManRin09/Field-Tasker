import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import {
  EmailAlreadyRegisteredError,
  PendingSignup,
  PendingSignupReferenceConflictError,
} from '../../domain/entities/pending-signup.entity.js';
import { Plan } from '../../domain/entities/plan.entity.js';
import type { PaymentGatewayPort } from '../../domain/ports/payment-gateway.port.js';
import type { PendingSignupRepositoryPort } from '../../domain/ports/pending-signup.repository.port.js';
import type { CheckoutIntentResponseDto } from '../dto/checkout-intent-response.dto.js';
import type { CreateCheckoutIntentDto } from '../dto/create-checkout-intent.dto.js';

const BCRYPT_SALT_ROUNDS = 12;
const SIGNUP_TTL_MINUTES = 60;
const MAX_REFERENCE_RETRIES = 3;

export class CreateCheckoutIntentUseCase {
  constructor(
    private readonly pendingSignupRepository: PendingSignupRepositoryPort,
    private readonly paymentGateway: PaymentGatewayPort,
  ) {}

  async execute(
    input: CreateCheckoutIntentDto,
  ): Promise<CheckoutIntentResponseDto> {
    const normalizedEmail = input.email.trim().toLowerCase();

    const emailInUse =
      await this.pendingSignupRepository.existsActiveUserByEmail(
        normalizedEmail,
      );
    if (emailInUse) {
      throw new EmailAlreadyRegisteredError(normalizedEmail);
    }

    const plan = Plan.fromCode(input.planCode);
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

    for (let attempt = 1; attempt <= MAX_REFERENCE_RETRIES; attempt++) {
      const reference = this.generateUniqueReference();

      const pendingSignup = PendingSignup.createNew({
        reference,
        companyName: input.companyName,
        adminName: input.adminName,
        email: normalizedEmail,
        phone: input.phone,
        city: input.city,
        country: input.country,
        location: input.location,
        passwordHash,
        planCode: plan.code,
        amountInCents: plan.price.amountInCents,
        currency: plan.price.currency,
        ttlMinutes: SIGNUP_TTL_MINUTES,
      });

      const checkoutPayload = this.paymentGateway.createCheckoutPayload({
        reference: pendingSignup.reference,
        amountInCents: pendingSignup.amountInCents,
        currency: pendingSignup.currency,
      });

      try {
        await this.pendingSignupRepository.create(pendingSignup);
        return checkoutPayload;
      } catch (error) {
        const canRetry =
          error instanceof PendingSignupReferenceConflictError &&
          attempt < MAX_REFERENCE_RETRIES;
        if (!canRetry) {
          throw error;
        }
      }
    }

    throw new PendingSignupReferenceConflictError('exhausted-retries');
  }

  private generateUniqueReference(): string {
    const suffix = randomBytes(6).toString('hex').toUpperCase();
    return `FT-${Date.now()}-${suffix}`;
  }
}
