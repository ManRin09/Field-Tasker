import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AllowExpiredSubscription } from '../../../core/decorators/allow-expired-subscription.decorator.js';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Public } from '../../../core/decorators/public.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import type {
  CheckoutIntentResponseDto,
  CheckoutStatusResponseDto,
} from '../../application/dto/checkout-intent-response.dto.js';
import { CreateCheckoutIntentUseCase } from '../../application/use-cases/create-checkout-intent.use-case.js';
import { GetCheckoutStatusUseCase } from '../../application/use-cases/get-checkout-status.use-case.js';
import {
  EmailAlreadyRegisteredError,
  PendingSignupNotFoundError,
  PendingSignupReferenceConflictError,
} from '../../domain/entities/pending-signup.entity.js';
import { InvalidPlanError } from '../../domain/entities/plan.entity.js';
import {
  EntitlementsService,
  type TenantEntitlementsDto,
} from '../../application/services/entitlements.service.js';
import {
  normalizeBillingPlanCode,
  type PlanChangeResultDto,
  PlanChangeService,
  type PlanChangeValidationDto,
  type SubscriptionOverviewDto,
} from '../../application/services/plan-change.service.js';
import { computeSubscriptionExpiryStatus } from '../../domain/utils/subscription-expiry.util.js';
import { ChangePlanRequestDto } from '../dto/change-plan-request.dto.js';
import { CreateCheckoutRequestDto } from '../dto/create-checkout-request.dto.js';

@AllowExpiredSubscription()
@Controller('billing')
export class BillingController {
  constructor(
    private readonly createCheckoutIntentUseCase: CreateCheckoutIntentUseCase,
    private readonly getCheckoutStatusUseCase: GetCheckoutStatusUseCase,
    private readonly entitlementsService: EntitlementsService,
    private readonly planChangeService: PlanChangeService,
    private readonly prisma: PrismaService,
  ) {}

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get('entitlements')
  async getTenantEntitlements(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('projectId') projectId?: string,
  ): Promise<TenantEntitlementsDto> {
    return this.entitlementsService.getTenantEntitlements(
      actor.tenantId,
      projectId,
    );
  }

  @Roles(UserRole.ADMIN)
  @Get('subscription')
  async getTenantSubscription(@CurrentUser() actor: AuthenticatedUser) {
    const subscription = await this.prisma.subscription.findUnique({
      where: { tenantId: actor.tenantId },
      select: {
        id: true,
        planCode: true,
        status: true,
        currentPeriodStart: true,
        currentPeriodEnd: true,
      },
    });
    if (!subscription) {
      throw new NotFoundException(
        'No se encontró una suscripción activa para la empresa.',
      );
    }
    const expiry = computeSubscriptionExpiryStatus({
      planCode: subscription.planCode,
      status: subscription.status,
      expiresAt: subscription.currentPeriodEnd,
    });
    return {
      ...subscription,
      planName: expiry.planName,
      expiresAt: expiry.expiresAt,
      daysRemaining: expiry.daysRemaining,
      isExpiringSoon: expiry.isExpiringSoon,
      isExpired: expiry.isExpired,
    };
  }

  @Roles(UserRole.ADMIN)
  @Get('subscription/overview')
  async getSubscriptionOverview(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<SubscriptionOverviewDto> {
    return this.planChangeService.getSubscriptionOverview(actor.tenantId);
  }

  @Roles(UserRole.ADMIN)
  @Get('plan-change/validate')
  async validatePlanChange(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('targetPlan') rawTargetPlan?: string,
  ): Promise<PlanChangeValidationDto> {
    try {
      const targetPlan = normalizeBillingPlanCode(rawTargetPlan ?? '');
      return await this.planChangeService.validatePlanChange(
        actor.tenantId,
        targetPlan,
      );
    } catch (error) {
      if (error instanceof InvalidPlanError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @Roles(UserRole.ADMIN)
  @Post('subscription/change-plan')
  @HttpCode(HttpStatus.CREATED)
  async changePlan(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: ChangePlanRequestDto,
  ): Promise<PlanChangeResultDto> {
    try {
      return await this.planChangeService.createPlanChangeCheckout(
        actor.tenantId,
        body.targetPlan,
      );
    } catch (error) {
      if (error instanceof InvalidPlanError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @Public()
  @Post('checkout-intents')
  @HttpCode(HttpStatus.CREATED)
  async createCheckoutIntent(
    @Body() body: CreateCheckoutRequestDto,
  ): Promise<CheckoutIntentResponseDto> {
    try {
      return await this.createCheckoutIntentUseCase.execute(
        body.toApplicationDto(),
      );
    } catch (error) {
      if (
        error instanceof EmailAlreadyRegisteredError ||
        error instanceof PendingSignupReferenceConflictError
      ) {
        throw new ConflictException(error.message);
      }
      if (error instanceof InvalidPlanError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  @Public()
  @Get('checkout-intents/by-transaction/:transactionId')
  async getCheckoutStatusByTransactionId(
    @Param('transactionId') transactionId: string,
  ): Promise<CheckoutStatusResponseDto> {
    try {
      return await this.getCheckoutStatusUseCase.executeByTransactionId(
        transactionId,
      );
    } catch (error) {
      if (error instanceof PendingSignupNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }

  @Public()
  @Get('checkout-intents/:reference/status')
  async getCheckoutStatus(
    @Param('reference') reference: string,
  ): Promise<CheckoutStatusResponseDto> {
    try {
      return await this.getCheckoutStatusUseCase.execute(reference);
    } catch (error) {
      if (error instanceof PendingSignupNotFoundError) {
        throw new NotFoundException(error.message);
      }
      throw error;
    }
  }
}
