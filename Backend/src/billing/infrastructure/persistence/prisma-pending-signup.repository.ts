import { Injectable, Logger } from '@nestjs/common';
import {
  PaymentStatus,
  PendingSignupStatus as PrismaPendingSignupStatus,
  PlanCode as PrismaPlanCode,
  Prisma,
  type PendingSignup as PrismaPendingSignupRecord,
} from '@prisma/client';
import { getCurrentRequestId } from '../../../core/context/request-context.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  EmailAlreadyRegisteredError,
  PendingSignup,
  PendingSignupReferenceConflictError,
  type PendingSignupStatus,
  resolveCityAndCountry,
} from '../../domain/entities/pending-signup.entity.js';
import type { PlanCode } from '../../domain/entities/plan.entity.js';
import type { PendingSignupRepositoryPort } from '../../domain/ports/pending-signup.repository.port.js';
import type { CurrencyCode } from '../../domain/value-objects/money.vo.js';

function toPrismaPlanCode(code: PlanCode): PrismaPlanCode {
  switch (code) {
    case 'basico':
      return PrismaPlanCode.BASIC;
    case 'pro':
      return PrismaPlanCode.PRO;
    case 'pro-plus':
      return PrismaPlanCode.PRO_PLUS;
  }
}

function toDomainPlanCode(code: PrismaPlanCode): PlanCode {
  switch (code) {
    case PrismaPlanCode.BASIC:
      return 'basico';
    case PrismaPlanCode.PRO:
      return 'pro';
    case PrismaPlanCode.PRO_PLUS:
      return 'pro-plus';
  }
}

function toPrismaPendingSignupStatus(
  status: PendingSignupStatus,
): PrismaPendingSignupStatus {
  switch (status) {
    case 'PENDING_PAYMENT':
      return PrismaPendingSignupStatus.PENDING_PAYMENT;
    case 'COMPLETED':
      return PrismaPendingSignupStatus.COMPLETED;
    case 'EXPIRED':
      return PrismaPendingSignupStatus.EXPIRED;
    case 'FAILED':
      return PrismaPendingSignupStatus.FAILED;
  }
}

function resolveFailurePaymentStatus(reason: string): PaymentStatus {
  const upper = reason.toUpperCase();
  if (upper.includes('VOIDED')) {
    return PaymentStatus.VOIDED;
  }
  if (upper.includes('ERROR')) {
    return PaymentStatus.ERROR;
  }
  return PaymentStatus.DECLINED;
}

function extractUniqueTargets(meta: unknown): string[] {
  if (typeof meta !== 'object' || meta === null) {
    return [];
  }
  const target = (meta as Record<string, unknown>)['target'];
  if (Array.isArray(target)) {
    return target.map((entry) => String(entry).toLowerCase());
  }
  if (typeof target === 'string' && target.trim().length > 0) {
    return [target.trim().toLowerCase()];
  }
  return [];
}

@Injectable()
export class PrismaPendingSignupRepository implements PendingSignupRepositoryPort {
  private readonly logger = new Logger(PrismaPendingSignupRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async existsActiveUserByEmail(email: string): Promise<boolean> {
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const existing = await this.prisma.user.findUnique({
        where: { email: normalizedEmail },
        select: { id: true },
      });

      return existing !== null;
    } catch (error) {
      this.logPersistenceError(
        'existsActiveUserByEmail',
        normalizedEmail,
        null,
        error,
      );
      throw error;
    }
  }

  async create(signup: PendingSignup): Promise<PendingSignup> {
    const { city, country } = resolveCityAndCountry({
      city: signup.city,
      country: signup.country,
      location: signup.location,
    });
    const prismaPlanCode = toPrismaPlanCode(signup.planCode);
    const prismaStatus = toPrismaPendingSignupStatus(signup.status);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const previousPending = await tx.pendingSignup.findMany({
          where: {
            email: signup.email,
            status: PrismaPendingSignupStatus.PENDING_PAYMENT,
          },
          select: { id: true, reference: true },
        });

        if (previousPending.length > 0) {
          await tx.pendingSignup.updateMany({
            where: {
              id: { in: previousPending.map((item) => item.id) },
            },
            data: {
              status: PrismaPendingSignupStatus.EXPIRED,
            },
          });

          await tx.paymentTransaction.updateMany({
            where: {
              reference: { in: previousPending.map((item) => item.reference) },
              status: PaymentStatus.PENDING,
            },
            data: {
              status: PaymentStatus.VOIDED,
            },
          });
        }

        const pendingRecord = await tx.pendingSignup.create({
          data: {
            reference: signup.reference,
            planCode: prismaPlanCode,
            companyName: signup.companyName,
            adminName: signup.adminName,
            email: signup.email,
            phone: signup.phone,
            city,
            country,
            passwordHash: signup.passwordHash,
            amountCents: signup.amountInCents,
            currency: signup.currency,
            status: prismaStatus,
            expiresAt: signup.expiresAt,
          },
        });

        await tx.paymentTransaction.upsert({
          where: { reference: pendingRecord.reference },
          create: {
            reference: pendingRecord.reference,
            pendingSignupId: pendingRecord.id,
            amountCents: pendingRecord.amountCents,
            currency: pendingRecord.currency,
            status: PaymentStatus.PENDING,
          },
          update: {
            pendingSignupId: pendingRecord.id,
            amountCents: pendingRecord.amountCents,
            currency: pendingRecord.currency,
            status: PaymentStatus.PENDING,
          },
        });

        return pendingRecord;
      });

      return this.toDomain(created, null, null);
    } catch (error) {
      this.logPersistenceError('create', signup.reference, prismaPlanCode, error);

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const targets = extractUniqueTargets(error.meta);
        if (targets.some((field) => field.includes('email'))) {
          throw new EmailAlreadyRegisteredError(signup.email);
        }
        throw new PendingSignupReferenceConflictError(signup.reference);
      }

      throw error;
    }
  }

  async findByReference(reference: string): Promise<PendingSignup | null> {
    const record = await this.prisma.pendingSignup.findUnique({
      where: { reference },
    });

    if (!record) {
      return null;
    }

    let tenantId: string | null = null;
    let userId: string | null = null;

    if (record.status === PrismaPendingSignupStatus.COMPLETED) {
      const user = await this.prisma.user.findUnique({
        where: { email: record.email },
        select: { id: true, tenantId: true },
      });
      if (user) {
        tenantId = user.tenantId;
        userId = user.id;
      }
    }

    return this.toDomain(record, tenantId, userId);
  }

  async markFailed(
    reference: string,
    reason: string,
  ): Promise<PendingSignup | null> {
    const existing = await this.prisma.pendingSignup.findUnique({
      where: { reference },
      select: { id: true, status: true },
    });

    if (!existing) {
      return null;
    }

    if (existing.status === PrismaPendingSignupStatus.COMPLETED) {
      return this.findByReference(reference);
    }

    const failurePaymentStatus = resolveFailurePaymentStatus(reason);

    const updated = await this.prisma.$transaction(async (tx) => {
      const pendingRecord = await tx.pendingSignup.update({
        where: { reference },
        data: {
          status: PrismaPendingSignupStatus.FAILED,
        },
      });

      await tx.paymentTransaction.updateMany({
        where: {
          reference,
          status: PaymentStatus.PENDING,
        },
        data: {
          status: failurePaymentStatus,
        },
      });

      return pendingRecord;
    });

    return this.toDomain(updated, null, null);
  }

  private logPersistenceError(
    operation: string,
    identifier: string,
    planCode: PrismaPlanCode | null,
    error: unknown,
  ): void {
    const requestId = getCurrentRequestId() ?? 'no-id';
    const context = planCode
      ? `operation=${operation}, reference=${identifier}, planCode=${planCode}`
      : `operation=${operation}, identifier=${identifier}`;

    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const cause = (error as Error & { cause?: unknown }).cause;
      const serializedCause =
        cause instanceof Error
          ? cause.message
          : this.safeSerialize(cause ?? error.message);
      this.logger.error(
        `[${requestId}] PendingSignup.${operation} failed (${context}) | Prisma code=${error.code} meta=${this.safeSerialize(error.meta ?? null)} cause=${serializedCause}`,
      );
      return;
    }

    if (error instanceof Prisma.PrismaClientInitializationError) {
      const cause = (error as Error & { cause?: unknown }).cause;
      this.logger.error(
        `[${requestId}] PendingSignup.${operation} failed (${context}) | Prisma code=${error.errorCode ?? 'INITIALIZATION_ERROR'} meta=null cause=${cause instanceof Error ? cause.message : error.message}`,
      );
      return;
    }

    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(
      `[${requestId}] PendingSignup.${operation} failed (${context}) | ${message}`,
    );
  }

  private safeSerialize(value: unknown): string {
    if (value === null || value === undefined) {
      return 'null';
    }
    if (typeof value === 'string') {
      return value.replace(/\s+/g, ' ').trim();
    }
    try {
      return JSON.stringify(value);
    } catch {
      return '[unserializable]';
    }
  }

  private toDomain(
    record: PrismaPendingSignupRecord,
    tenantId: string | null,
    userId: string | null,
  ): PendingSignup {
    const { city, country, location } = resolveCityAndCountry({
      city: record.city,
      country: record.country,
    });

    return PendingSignup.rehydrate({
      id: record.id,
      reference: record.reference,
      companyName: record.companyName,
      adminName: record.adminName,
      email: record.email,
      phone: record.phone,
      city,
      country,
      location,
      passwordHash: record.passwordHash,
      planCode: toDomainPlanCode(record.planCode),
      amountInCents: record.amountCents,
      currency: record.currency as CurrencyCode,
      status: record.status as PendingSignupStatus,
      expiresAt: record.expiresAt,
      failureReason: null,
      tenantId,
      userId,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  }
}
