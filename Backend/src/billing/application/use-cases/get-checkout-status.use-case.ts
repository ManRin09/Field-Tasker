import { PendingSignupNotFoundError } from '../../domain/entities/pending-signup.entity.js';
import { Plan } from '../../domain/entities/plan.entity.js';
import type { AccountActivationPort } from '../../domain/ports/account-activation.port.js';
import type { PaymentGatewayPort } from '../../domain/ports/payment-gateway.port.js';
import type {
  PendingSignupRepositoryPort,
  TerminalPaymentFailureStatus,
} from '../../domain/ports/pending-signup.repository.port.js';
import type { CheckoutStatusResponseDto } from '../dto/checkout-intent-response.dto.js';

const TERMINAL_FAILURE_STATUSES = new Set<TerminalPaymentFailureStatus>([
  'DECLINED',
  'VOIDED',
  'ERROR',
]);

export class GetCheckoutStatusUseCase {
  constructor(
    private readonly pendingSignupRepository: PendingSignupRepositoryPort,
    private readonly paymentGateway?: PaymentGatewayPort,
    private readonly accountActivation?: AccountActivationPort,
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
      transactionId: pendingSignup.wompiTransactionId,
      failureReason: pendingSignup.failureReason,
    };
  }

  async executeByTransactionId(
    transactionId: string,
  ): Promise<CheckoutStatusResponseDto> {
    const normalizedId = transactionId.trim();
    if (!normalizedId || !this.paymentGateway) {
      throw new PendingSignupNotFoundError(normalizedId);
    }

    const tx = await this.paymentGateway.fetchTransactionById(normalizedId);
    if (!tx?.reference) {
      throw new PendingSignupNotFoundError(normalizedId);
    }

    const pendingSignup = await this.pendingSignupRepository.findByReference(
      tx.reference,
    );
    if (!pendingSignup) {
      throw new PendingSignupNotFoundError(tx.reference);
    }

    if (pendingSignup.status === 'PENDING_PAYMENT') {
      const txStatus = tx.status.trim().toUpperCase();

      if (txStatus === 'APPROVED' && this.accountActivation) {
        const amountsMatch =
          tx.amountInCents === pendingSignup.amountInCents &&
          tx.currency.toUpperCase() === pendingSignup.currency.toUpperCase();

        if (amountsMatch) {
          const plan = Plan.fromCode(pendingSignup.planCode);
          await this.accountActivation.activateFromApprovedPayment({
            pendingSignup,
            plan,
            payment: {
              providerTransactionId: tx.id,
              reference: tx.reference,
              amountInCents: tx.amountInCents,
              currency: tx.currency.toUpperCase(),
              paymentMethodType: tx.paymentMethodType,
              rawPayload: {
                source: 'wompi_transaction_lookup',
                transaction: {
                  id: tx.id,
                  reference: tx.reference,
                  status: txStatus,
                  amount_in_cents: tx.amountInCents,
                  currency: tx.currency,
                  payment_method_type: tx.paymentMethodType,
                },
              },
            },
            webhookEvent: {
              eventId: `wompi-tx-sync:${tx.id}:APPROVED`,
              provider: 'WOMPI',
              eventType: 'transaction.lookup_sync',
              reference: tx.reference,
              status: txStatus,
              payload: {
                source: 'wompi_transaction_lookup',
                transactionId: tx.id,
                reference: tx.reference,
                status: txStatus,
              },
            },
          });
        } else {
          await this.pendingSignupRepository.markFailed(
            pendingSignup.reference,
            `Monto o moneda inconsistente al verificar transacción ${tx.id}.`,
            {
              wompiTransactionId: tx.id,
              paymentStatus: 'ERROR',
            },
          );
        }
      } else if (
        TERMINAL_FAILURE_STATUSES.has(txStatus as TerminalPaymentFailureStatus)
      ) {
        const paymentStatus = txStatus as TerminalPaymentFailureStatus;
        const failureOptions = {
          wompiTransactionId: tx.id,
          paymentStatus,
          rawPayload: {
            source: 'wompi_transaction_lookup',
            statusMessage: tx.statusMessage ?? null,
            data: {
              transaction: {
                id: tx.id,
                reference: tx.reference,
                status: txStatus,
                status_message: tx.statusMessage ?? null,
              },
            },
          },
        };

        if (
          pendingSignup.isExpired() &&
          this.pendingSignupRepository.markExpired
        ) {
          await this.pendingSignupRepository.markExpired(
            pendingSignup.reference,
            failureOptions,
          );
        } else {
          await this.pendingSignupRepository.markFailed(
            pendingSignup.reference,
            tx.statusMessage?.trim() ||
              `Pago ${txStatus} (transacción ${tx.id})`,
            failureOptions,
          );
        }
      }
    }

    return this.execute(tx.reference);
  }
}
