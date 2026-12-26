import { InvalidWebhookSignatureError } from '../../domain/entities/pending-signup.entity.js';
import { Plan } from '../../domain/entities/plan.entity.js';
import type { AccountActivationPort } from '../../domain/ports/account-activation.port.js';
import type { PaymentGatewayPort } from '../../domain/ports/payment-gateway.port.js';
import type {
  PendingSignupRepositoryPort,
  TerminalPaymentFailureStatus,
} from '../../domain/ports/pending-signup.repository.port.js';
import type { WebhookEventStorePort } from '../../domain/ports/webhook-event.store.port.js';
import type {
  ProcessWompiWebhookInputDto,
  ProcessWompiWebhookResultDto,
} from '../dto/checkout-intent-response.dto.js';

const TERMINAL_FAILURE_STATUSES = new Set(['DECLINED', 'VOIDED', 'ERROR']);

interface ParsedWompiTransactionEvent {
  readonly eventId: string;
  readonly eventType: string;
  readonly transactionId: string;
  readonly reference: string | null;
  readonly status: string;
  readonly amountInCents: number;
  readonly currency: string;
  readonly paymentMethodType: string | null;
}

export class ProcessWompiWebhookUseCase {
  constructor(
    private readonly paymentGateway: PaymentGatewayPort,
    private readonly pendingSignupRepository: PendingSignupRepositoryPort,
    private readonly accountActivation: AccountActivationPort,
    private readonly webhookEventStore: WebhookEventStorePort,
  ) {}

  async execute(
    input: ProcessWompiWebhookInputDto,
  ): Promise<ProcessWompiWebhookResultDto> {
    const isValidSignature = this.paymentGateway.verifyWebhookSignature({
      payload: input.payload,
      headerChecksum: input.headerChecksum,
    });

    if (!isValidSignature) {
      throw new InvalidWebhookSignatureError();
    }

    const parsed = this.parseEvent(input.payload);
    if (!parsed) {
      return {
        received: true,
        duplicated: false,
        action: 'IGNORED',
        reference: null,
        status: 'UNSUPPORTED_EVENT',
      };
    }

    const alreadyProcessed = await this.webhookEventStore.hasBeenProcessed(
      parsed.eventId,
    );
    if (alreadyProcessed) {
      return {
        received: true,
        duplicated: true,
        action: 'IGNORED',
        reference: parsed.reference,
        status: parsed.status,
      };
    }

    if (!parsed.reference) {
      await this.webhookEventStore.recordProcessed({
        eventId: parsed.eventId,
        provider: 'WOMPI',
        eventType: parsed.eventType,
        reference: null,
        status: parsed.status,
        payload: input.payload,
      });

      return {
        received: true,
        duplicated: false,
        action: 'IGNORED',
        reference: null,
        status: parsed.status,
      };
    }

    const pendingSignup = await this.pendingSignupRepository.findByReference(
      parsed.reference,
    );
    if (!pendingSignup) {
      await this.webhookEventStore.recordProcessed({
        eventId: parsed.eventId,
        provider: 'WOMPI',
        eventType: parsed.eventType,
        reference: parsed.reference,
        status: `UNKNOWN_REFERENCE:${parsed.status}`,
        payload: input.payload,
      });

      return {
        received: true,
        duplicated: false,
        action: 'IGNORED',
        reference: parsed.reference,
        status: parsed.status,
      };
    }

    if (pendingSignup.status === 'COMPLETED') {
      await this.webhookEventStore.recordProcessed({
        eventId: parsed.eventId,
        provider: 'WOMPI',
        eventType: parsed.eventType,
        reference: parsed.reference,
        status: `ALREADY_COMPLETED:${parsed.status}`,
        payload: input.payload,
      });

      return {
        received: true,
        duplicated: true,
        action: 'IGNORED',
        reference: parsed.reference,
        status: parsed.status,
      };
    }

    if (parsed.status === 'APPROVED') {
      if (
        parsed.amountInCents !== pendingSignup.amountInCents ||
        parsed.currency.toUpperCase() !== pendingSignup.currency.toUpperCase()
      ) {
        const mismatchReason = `Monto o moneda inconsistente: recibido ${parsed.amountInCents} ${parsed.currency}, esperado ${pendingSignup.amountInCents} ${pendingSignup.currency}.`;
        await this.pendingSignupRepository.markFailed(
          pendingSignup.reference,
          mismatchReason,
          {
            wompiTransactionId: parsed.transactionId,
            paymentStatus: 'ERROR',
            rawPayload: input.payload,
          },
        );
        await this.webhookEventStore.recordProcessed({
          eventId: parsed.eventId,
          provider: 'WOMPI',
          eventType: parsed.eventType,
          reference: parsed.reference,
          status: 'AMOUNT_MISMATCH',
          payload: input.payload,
        });

        return {
          received: true,
          duplicated: false,
          action: 'MARKED_FAILED',
          reference: parsed.reference,
          status: 'AMOUNT_MISMATCH',
        };
      }

      const plan = Plan.fromCode(pendingSignup.planCode);
      const activation =
        await this.accountActivation.activateFromApprovedPayment({
          pendingSignup,
          plan,
          payment: {
            providerTransactionId: parsed.transactionId,
            reference: parsed.reference,
            amountInCents: parsed.amountInCents,
            currency: parsed.currency.toUpperCase(),
            paymentMethodType: parsed.paymentMethodType,
            rawPayload: input.payload,
          },
          webhookEvent: {
            eventId: parsed.eventId,
            provider: 'WOMPI',
            eventType: parsed.eventType,
            reference: parsed.reference,
            status: parsed.status,
            payload: input.payload,
          },
        });

      return {
        received: true,
        duplicated: activation.alreadyCompleted,
        action: activation.alreadyCompleted ? 'IGNORED' : 'ACTIVATED',
        reference: parsed.reference,
        status: parsed.status,
      };
    }

    if (TERMINAL_FAILURE_STATUSES.has(parsed.status)) {
      const paymentStatus = parsed.status as TerminalPaymentFailureStatus;
      const failureOptions = {
        wompiTransactionId: parsed.transactionId,
        paymentStatus,
        rawPayload: input.payload,
      };

      const isExpired = pendingSignup.isExpired();
      if (isExpired && this.pendingSignupRepository.markExpired) {
        await this.pendingSignupRepository.markExpired(
          pendingSignup.reference,
          failureOptions,
        );
      } else {
        await this.pendingSignupRepository.markFailed(
          pendingSignup.reference,
          `Pago ${parsed.status} (transacción ${parsed.transactionId})`,
          failureOptions,
        );
      }

      await this.webhookEventStore.recordProcessed({
        eventId: parsed.eventId,
        provider: 'WOMPI',
        eventType: parsed.eventType,
        reference: parsed.reference,
        status: parsed.status,
        payload: input.payload,
      });

      return {
        received: true,
        duplicated: false,
        action: isExpired ? 'MARKED_EXPIRED' : 'MARKED_FAILED',
        reference: parsed.reference,
        status: parsed.status,
      };
    }

    if (pendingSignup.isExpired() && this.pendingSignupRepository.markExpired) {
      await this.pendingSignupRepository.markExpired(pendingSignup.reference, {
        wompiTransactionId: parsed.transactionId,
        rawPayload: input.payload,
      });

      await this.webhookEventStore.recordProcessed({
        eventId: parsed.eventId,
        provider: 'WOMPI',
        eventType: parsed.eventType,
        reference: parsed.reference,
        status: `EXPIRED:${parsed.status}`,
        payload: input.payload,
      });

      return {
        received: true,
        duplicated: false,
        action: 'MARKED_EXPIRED',
        reference: parsed.reference,
        status: parsed.status,
      };
    }

    await this.webhookEventStore.recordProcessed({
      eventId: parsed.eventId,
      provider: 'WOMPI',
      eventType: parsed.eventType,
      reference: parsed.reference,
      status: parsed.status,
      payload: input.payload,
    });

    return {
      received: true,
      duplicated: false,
      action: 'IGNORED',
      reference: parsed.reference,
      status: parsed.status,
    };
  }

  private parseEvent(
    payload: Record<string, unknown>,
  ): ParsedWompiTransactionEvent | null {
    const eventType =
      typeof payload['event'] === 'string' ? payload['event'] : 'unknown';
    const data = this.asRecord(payload['data']);
    const transaction = this.asRecord(data?.['transaction']);
    if (!transaction) {
      return null;
    }

    const transactionId =
      typeof transaction['id'] === 'string' ? transaction['id'] : null;
    const status =
      typeof transaction['status'] === 'string'
        ? transaction['status'].toUpperCase()
        : null;
    const amountInCents =
      typeof transaction['amount_in_cents'] === 'number'
        ? transaction['amount_in_cents']
        : null;

    if (!transactionId || !status || amountInCents === null) {
      return null;
    }

    const reference =
      typeof transaction['reference'] === 'string' &&
      transaction['reference'].trim().length > 0
        ? transaction['reference'].trim()
        : null;
    const currency =
      typeof transaction['currency'] === 'string'
        ? transaction['currency']
        : 'COP';
    const paymentMethodType =
      typeof transaction['payment_method_type'] === 'string'
        ? transaction['payment_method_type']
        : null;

    const timestamp =
      typeof payload['timestamp'] === 'number' ||
      typeof payload['timestamp'] === 'string'
        ? String(payload['timestamp'])
        : '0';

    const explicitEventId =
      typeof payload['id'] === 'string' && payload['id'].trim().length > 0
        ? payload['id'].trim()
        : null;

    const eventId =
      explicitEventId ?? `${eventType}:${transactionId}:${status}:${timestamp}`;

    return {
      eventId,
      eventType,
      transactionId,
      reference,
      status,
      amountInCents,
      currency,
      paymentMethodType,
    };
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return null;
  }
}
