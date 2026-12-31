import { Controller, Get } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AllowExpiredSubscription } from '../../../core/decorators/allow-expired-subscription.decorator.js';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import type { SubscriptionStatusDto } from '../../domain/utils/subscription-expiry.util.js';
import { SubscriptionStatusService } from '../../application/services/subscription-status.service.js';

@AllowExpiredSubscription()
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly subscriptionStatusService: SubscriptionStatusService,
  ) {}

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get('status')
  async getStatus(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<SubscriptionStatusDto> {
    return this.subscriptionStatusService.getTenantSubscriptionStatus(
      actor.tenantId,
    );
  }
}
