import { Module, forwardRef } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { StorageModule } from '../storage/storage.module.js';
import { CreateCheckoutIntentUseCase } from './application/use-cases/create-checkout-intent.use-case.js';
import { GetCheckoutStatusUseCase } from './application/use-cases/get-checkout-status.use-case.js';
import { ProcessWompiWebhookUseCase } from './application/use-cases/process-wompi-webhook.use-case.js';
import {
  ACCOUNT_ACTIVATION_PORT,
  type AccountActivationPort,
} from './domain/ports/account-activation.port.js';
import {
  PAYMENT_GATEWAY_PORT,
  type PaymentGatewayPort,
} from './domain/ports/payment-gateway.port.js';
import {
  PENDING_SIGNUP_REPOSITORY_PORT,
  type PendingSignupRepositoryPort,
} from './domain/ports/pending-signup.repository.port.js';
import {
  WEBHOOK_EVENT_STORE_PORT,
  type WebhookEventStorePort,
} from './domain/ports/webhook-event.store.port.js';
import { EntitlementsService } from './application/services/entitlements.service.js';
import { PlanChangeService } from './application/services/plan-change.service.js';
import { FeatureFlagGuard } from './infrastructure/guards/feature-flag.guard.js';
import { SubscriptionActiveGuard } from './infrastructure/guards/subscription-active.guard.js';
import { SubscriptionStatusService } from './application/services/subscription-status.service.js';
import { WompiHttpGateway } from './infrastructure/gateways/wompi-http.gateway.js';
import { WompiSignatureVerifier } from './infrastructure/gateways/wompi-signature.verifier.js';
import { PrismaAccountActivationAdapter } from './infrastructure/persistence/prisma-account-activation.adapter.js';
import { PrismaPendingSignupRepository } from './infrastructure/persistence/prisma-pending-signup.repository.js';
import { PrismaWebhookEventStore } from './infrastructure/persistence/prisma-webhook-event.store.js';
import { BillingController } from './presentation/controllers/billing.controller.js';
import { SubscriptionsController } from './presentation/controllers/subscriptions.controller.js';
import { WompiWebhooksController } from './presentation/controllers/wompi-webhooks.controller.js';

@Module({
  imports: [StorageModule, forwardRef(() => ProjectsModule)],
  controllers: [
    BillingController,
    SubscriptionsController,
    WompiWebhooksController,
  ],
  providers: [
    WompiSignatureVerifier,
    EntitlementsService,
    PlanChangeService,
    SubscriptionStatusService,
    FeatureFlagGuard,
    SubscriptionActiveGuard,
    {
      provide: PENDING_SIGNUP_REPOSITORY_PORT,
      useClass: PrismaPendingSignupRepository,
    },
    {
      provide: ACCOUNT_ACTIVATION_PORT,
      useClass: PrismaAccountActivationAdapter,
    },
    {
      provide: PAYMENT_GATEWAY_PORT,
      useClass: WompiHttpGateway,
    },
    {
      provide: WEBHOOK_EVENT_STORE_PORT,
      useClass: PrismaWebhookEventStore,
    },
    {
      provide: CreateCheckoutIntentUseCase,
      useFactory: (
        pendingSignupRepository: PendingSignupRepositoryPort,
        paymentGateway: PaymentGatewayPort,
      ) =>
        new CreateCheckoutIntentUseCase(
          pendingSignupRepository,
          paymentGateway,
        ),
      inject: [PENDING_SIGNUP_REPOSITORY_PORT, PAYMENT_GATEWAY_PORT],
    },
    {
      provide: ProcessWompiWebhookUseCase,
      useFactory: (
        paymentGateway: PaymentGatewayPort,
        pendingSignupRepository: PendingSignupRepositoryPort,
        accountActivation: AccountActivationPort,
        webhookEventStore: WebhookEventStorePort,
      ) =>
        new ProcessWompiWebhookUseCase(
          paymentGateway,
          pendingSignupRepository,
          accountActivation,
          webhookEventStore,
        ),
      inject: [
        PAYMENT_GATEWAY_PORT,
        PENDING_SIGNUP_REPOSITORY_PORT,
        ACCOUNT_ACTIVATION_PORT,
        WEBHOOK_EVENT_STORE_PORT,
      ],
    },
    {
      provide: GetCheckoutStatusUseCase,
      useFactory: (
        pendingSignupRepository: PendingSignupRepositoryPort,
        paymentGateway: PaymentGatewayPort,
        accountActivation: AccountActivationPort,
      ) =>
        new GetCheckoutStatusUseCase(
          pendingSignupRepository,
          paymentGateway,
          accountActivation,
        ),
      inject: [
        PENDING_SIGNUP_REPOSITORY_PORT,
        PAYMENT_GATEWAY_PORT,
        ACCOUNT_ACTIVATION_PORT,
      ],
    },
  ],
  exports: [
    CreateCheckoutIntentUseCase,
    ProcessWompiWebhookUseCase,
    GetCheckoutStatusUseCase,
    EntitlementsService,
    PlanChangeService,
    SubscriptionStatusService,
    FeatureFlagGuard,
    SubscriptionActiveGuard,
  ],
})
export class BillingModule {}
