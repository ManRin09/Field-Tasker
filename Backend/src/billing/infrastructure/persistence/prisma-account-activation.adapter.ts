import { Injectable } from '@nestjs/common';
import {
  PaymentStatus,
  PendingSignupStatus,
  Prisma,
  SubscriptionStatus,
  UserRole,
} from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  EmailAlreadyRegisteredError,
  PendingSignupNotFoundError,
} from '../../domain/entities/pending-signup.entity.js';
import type {
  AccountActivationPort,
  ActivateAccountCommand,
  ActivatedAccountResult,
} from '../../domain/ports/account-activation.port.js';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const BYTES_PER_GB = BigInt(1024) * BigInt(1024) * BigInt(1024);

@Injectable()
export class PrismaAccountActivationAdapter implements AccountActivationPort {
  constructor(private readonly prisma: PrismaService) {}

  async activateFromApprovedPayment(
    command: ActivateAccountCommand,
  ): Promise<ActivatedAccountResult> {
    const activatedAt = command.activatedAt ?? new Date();
    const periodDurationMs =
      command.plan.billingPeriodDays > 0
        ? command.plan.billingPeriodDays * 24 * 60 * 60 * 1000
        : THIRTY_DAYS_MS;
    const currentPeriodEnd = new Date(activatedAt.getTime() + periodDurationMs);
    const storageLimitBytes = BigInt(command.plan.storageBaseGb) * BYTES_PER_GB;

    return this.prisma.$transaction(async (tx) => {
      const currentPending = await tx.pendingSignup.findUnique({
        where: { reference: command.pendingSignup.reference },
      });

      if (!currentPending) {
        throw new PendingSignupNotFoundError(command.pendingSignup.reference);
      }

      if (currentPending.status === PendingSignupStatus.COMPLETED) {
        return this.buildAlreadyCompletedResult(
          tx,
          currentPending.id,
          currentPending.email,
          command,
        );
      }

      const claimed = await tx.pendingSignup.updateMany({
        where: {
          id: currentPending.id,
          status: {
            not: PendingSignupStatus.COMPLETED,
          },
        },
        data: {
          status: PendingSignupStatus.COMPLETED,
        },
      });

      if (claimed.count === 0) {
        return this.buildAlreadyCompletedResult(
          tx,
          currentPending.id,
          currentPending.email,
          command,
        );
      }

      const existingUser = await tx.user.findUnique({
        where: { email: currentPending.email },
        select: { id: true },
      });

      if (existingUser) {
        throw new EmailAlreadyRegisteredError(currentPending.email);
      }

      const tenant = await tx.tenant.create({
        data: {
          name: currentPending.companyName,
          city: currentPending.city,
          country: currentPending.country?.trim() || 'Colombia',
          phone: currentPending.phone,
          storageUsedBytes: BigInt(0),
          storageLimitBytes,
        },
      });

      const user = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: currentPending.email,
          fullName: currentPending.adminName,
          phone: currentPending.phone,
          passwordHash: currentPending.passwordHash,
          role: UserRole.ADMIN,
          isActive: true,
        },
      });

      const subscription = await tx.subscription.create({
        data: {
          tenantId: tenant.id,
          planCode: currentPending.planCode,
          status: SubscriptionStatus.ACTIVE,
          currentPeriodStart: activatedAt,
          currentPeriodEnd,
        },
      });

      const paymentTransaction = await tx.paymentTransaction.upsert({
        where: { reference: command.payment.reference },
        create: {
          reference: command.payment.reference,
          wompiTransactionId: command.payment.providerTransactionId,
          tenantId: tenant.id,
          pendingSignupId: currentPending.id,
          amountCents: command.payment.amountInCents,
          currency: command.payment.currency,
          status: PaymentStatus.APPROVED,
          rawPayload: command.payment.rawPayload as Prisma.InputJsonValue,
        },
        update: {
          wompiTransactionId: command.payment.providerTransactionId,
          tenantId: tenant.id,
          pendingSignupId: currentPending.id,
          amountCents: command.payment.amountInCents,
          currency: command.payment.currency,
          status: PaymentStatus.APPROVED,
          rawPayload: command.payment.rawPayload as Prisma.InputJsonValue,
        },
      });

      await tx.webhookEvent.upsert({
        where: { eventId: command.webhookEvent.eventId },
        create: {
          eventId: command.webhookEvent.eventId,
          eventType: command.webhookEvent.eventType,
          payload: command.webhookEvent.payload as Prisma.InputJsonValue,
        },
        update: {},
      });

      return {
        tenantId: tenant.id,
        userId: user.id,
        subscriptionId: subscription.id,
        paymentTransactionId: paymentTransaction.id,
        pendingSignupId: currentPending.id,
        alreadyCompleted: false,
      };
    });
  }

  private async buildAlreadyCompletedResult(
    tx: Prisma.TransactionClient,
    pendingSignupId: string,
    email: string,
    command: ActivateAccountCommand,
  ): Promise<ActivatedAccountResult> {
    const [existingUser, existingTransaction] = await Promise.all([
      tx.user.findUnique({
        where: { email },
        select: { id: true, tenantId: true },
      }),
      tx.paymentTransaction.findUnique({
        where: { reference: command.payment.reference },
        select: { id: true },
      }),
    ]);

    const existingSubscription = existingUser
      ? await tx.subscription.findUnique({
          where: { tenantId: existingUser.tenantId },
          select: { id: true },
        })
      : null;

    await tx.webhookEvent.upsert({
      where: { eventId: command.webhookEvent.eventId },
      create: {
        eventId: command.webhookEvent.eventId,
        eventType: command.webhookEvent.eventType,
        payload: command.webhookEvent.payload as Prisma.InputJsonValue,
      },
      update: {},
    });

    return {
      tenantId: existingUser?.tenantId ?? '',
      userId: existingUser?.id ?? '',
      subscriptionId: existingSubscription?.id ?? '',
      paymentTransactionId: existingTransaction?.id ?? '',
      pendingSignupId,
      alreadyCompleted: true,
    };
  }
}
