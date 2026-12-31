import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  computeSubscriptionExpiryStatus,
  type SubscriptionStatusDto,
} from '../../domain/utils/subscription-expiry.util.js';

@Injectable()
export class SubscriptionStatusService {
  constructor(private readonly prisma: PrismaService) {}

  async getTenantSubscriptionStatus(
    tenantId: string,
    now?: Date,
  ): Promise<SubscriptionStatusDto> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { tenantId: tenantId.trim() },
      select: {
        planCode: true,
        status: true,
        currentPeriodEnd: true,
      },
    });

    if (!subscription) {
      return computeSubscriptionExpiryStatus({
        planCode: null,
        status: null,
        expiresAt: null,
        now,
      });
    }

    return computeSubscriptionExpiryStatus({
      planCode: subscription.planCode,
      status: subscription.status,
      expiresAt: subscription.currentPeriodEnd,
      now,
    });
  }
}
