import { PendingSignupNotFoundError } from '../../domain/entities/pending-signup.entity.js';
import type { PendingSignupRepositoryPort } from '../../domain/ports/pending-signup.repository.port.js';
import type { CheckoutStatusResponseDto } from '../dto/checkout-intent-response.dto.js';

export class GetCheckoutStatusUseCase {
  constructor(
    private readonly pendingSignupRepository: PendingSignupRepositoryPort,
  ) {}

  async execute(reference: string): Promise<CheckoutStatusResponseDto> {
    const normalizedReference = reference.trim();
    const pendingSignup =
      await this.pendingSignupRepository.findByReference(normalizedReference);

    if (!pendingSignup) {
      throw new PendingSignupNotFoundError(normalizedReference);
    }

    const effectiveStatus = pendingSignup.resolveEffectiveStatus();

    return {
      reference: pendingSignup.reference,
      status: effectiveStatus,
      planCode: pendingSignup.planCode,
      amountInCents: pendingSignup.amountInCents,
      currency: pendingSignup.currency,
      expiresAt: pendingSignup.expiresAt.toISOString(),
      activated: effectiveStatus === 'COMPLETED',
      tenantId: pendingSignup.tenantId,
      userId: pendingSignup.userId,
      failureReason: pendingSignup.failureReason,
    };
  }
}
