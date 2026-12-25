import { Injectable, Logger } from '@nestjs/common';
import {
  PendingSignupStatus as PrismaPendingSignupStatus,
  PlanCode as PrismaPlanCode,
  Prisma,
  type PendingSignup as PrismaPendingSignupRecord,
} from '@prisma/client';
import { PrismaService } from '../../../../shared/prisma/prisma.service.js';
import {
  PendingSignup,
  type PendingSignupStatus,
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

function splitLocation(location: string | null): {
  city: string | null;
  country: string | null;
} {
  if (!location || !location.trim()) {
    return { city: null, country: null };
  }
  const parts = location
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length >= 2) {
    return {
      city: parts[0],
      country: parts.slice(1).join(', '),
    };
  }
  return { city: parts[0] ?? null, country: null };
}

function combineLocation(
  city: string | null,
  country: string | null,
): string | null {
  const parts = [city, country].filter((part): part is string =>
    Boolean(part && part.trim()),
  );
  return parts.length > 0 ? parts.join(', ') : null;
}

@Injectable()
export class PrismaPendingSignupRepository implements PendingSignupRepositoryPort {
  private readonly logger = new Logger(PrismaPendingSignupRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async existsActiveUserByEmail(email: string): Promise<boolean> {
    const existing = await this.prisma.user.findUnique({
      where: {
        email: email.trim().toLowerCase(),
      },
      select: { id: true },
    });

    return existing !== null;
  }

  async create(signup: PendingSignup): Promise<PendingSignup> {
    const { city, country } = splitLocation(signup.location);
    const prismaPlanCode = toPrismaPlanCode(signup.planCode);
    const prismaStatus = toPrismaPendingSignupStatus(signup.status);

    try {
      const created = await this.prisma.pendingSignup.create({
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

      return this.toDomain(created, null, null);
    } catch (error) {
      this.logPersistenceError('create', signup.reference, prismaPlanCode, error);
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
    _reason: string,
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

    const updated = await this.prisma.pendingSignup.update({
      where: { reference },
      data: {
        status: PrismaPendingSignupStatus.FAILED,
      },
    });

    return this.toDomain(updated, null, null);
  }

  private logPersistenceError(
    operation: string,
    reference: string,
    planCode: PrismaPlanCode,
    error: unknown,
  ): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const cause = (error as Error & { cause?: unknown }).cause;
      this.logger.error(
        `PendingSignup.${operation} failed (reference=${reference}, planCode=${planCode}) | Prisma code=${error.code} meta=${JSON.stringify(error.meta ?? null)} cause=${cause instanceof Error ? cause.message : JSON.stringify(cause ?? null)}`,
      );
      return;
    }

    const message = error instanceof Error ? error.message : String(error);
    this.logger.error(
      `PendingSignup.${operation} failed (reference=${reference}, planCode=${planCode}) | ${message}`,
    );
  }

  private toDomain(
    record: PrismaPendingSignupRecord,
    tenantId: string | null,
    userId: string | null,
  ): PendingSignup {
    return PendingSignup.rehydrate({
      id: record.id,
      reference: record.reference,
      companyName: record.companyName,
      adminName: record.adminName,
      email: record.email,
      phone: record.phone,
      location: combineLocation(record.city, record.country),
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
