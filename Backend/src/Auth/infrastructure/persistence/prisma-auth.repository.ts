import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { toBillingPlanCode } from '../../../billing/domain/constants/plan-limits.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  type AuthPlanCode,
  type AuthSubscriptionStatus,
  AuthUserEntity,
  type AuthUserRole,
} from '../../domain/entities/auth-user.entity.js';
import type { AuthRepositoryPort } from '../../domain/ports/auth-repository.port.js';

const AUTH_USER_INCLUDE = {
  tenant: {
    include: {
      subscription: true,
    },
  },
} as const satisfies Prisma.UserInclude;

type AuthUserWithTenantRecord = Prisma.UserGetPayload<{
  include: typeof AUTH_USER_INCLUDE;
}>;

@Injectable()
export class PrismaAuthRepository implements AuthRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async findByEmailWithTenant(email: string): Promise<AuthUserEntity | null> {
    const record = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      include: AUTH_USER_INCLUDE,
    });

    return record ? this.toDomain(record) : null;
  }

  async findByIdInTenantWithTenant(
    userId: string,
    tenantId: string,
  ): Promise<AuthUserEntity | null> {
    const record = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      include: AUTH_USER_INCLUDE,
    });

    return record ? this.toDomain(record) : null;
  }

  async updatePasswordHashInTenant(
    userId: string,
    tenantId: string,
    passwordHash: string,
  ): Promise<Date | null> {
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.user.updateMany({
        where: { id: userId, tenantId },
        data: { passwordHash },
      });

      if (result.count === 0) {
        return null;
      }

      const updated = await tx.user.findFirst({
        where: { id: userId, tenantId },
        select: { updatedAt: true },
      });

      return updated?.updatedAt ?? null;
    });
  }

  private toDomain(record: AuthUserWithTenantRecord): AuthUserEntity {
    const subscription = record.tenant.subscription;
    // Allow login/session hydration even when the subscription is expired/past_due
    // so ADMIN can access billing to renew and TECH/SUPERVISOR see the lockout screen.
    const isTenantActive = subscription !== null;

    return AuthUserEntity.rehydrate({
      id: record.id,
      tenantId: record.tenantId,
      fullName: record.fullName,
      email: record.email,
      phone: record.phone,
      passwordHash: record.passwordHash,
      role: record.role as AuthUserRole,
      isActive: record.isActive,
      tenant: {
        id: record.tenant.id,
        name: record.tenant.name,
        planCode: subscription?.planCode
          ? (toBillingPlanCode(subscription.planCode) as AuthPlanCode)
          : null,
        subscriptionStatus:
          (subscription?.status as AuthSubscriptionStatus | undefined) ?? null,
        isActive: isTenantActive,
      },
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  }
}
