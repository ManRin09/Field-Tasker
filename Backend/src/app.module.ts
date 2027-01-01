import {
  type MiddlewareConsumer,
  Module,
  type NestModule,
  RequestMethod,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from './Auth/auth.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { HttpExceptionFilter } from './core/filters/http-exception.filter.js';
import { JwtAuthGuard } from './core/guards/jwt-auth.guard.js';
import { RolesGuard } from './core/guards/roles.guard.js';
import { TenantScopeGuard } from './core/guards/tenant-scope.guard.js';
import { ResponseTransformInterceptor } from './core/interceptors/response-transform.interceptor.js';
import { TimeoutInterceptor } from './core/interceptors/timeout.interceptor.js';
import { RawBodyMiddleware } from './core/middlewares/raw-body.middleware.js';
import { RequestLoggerMiddleware } from './core/middlewares/request-logger.middleware.js';
import { ActasDocumentsModule } from './actas-documents/actas-documents.module.js';
import { BillingModule } from './billing/billing.module.js';
import { SubscriptionActiveGuard } from './billing/infrastructure/guards/subscription-active.guard.js';
import { ProjectInvitesModule } from './project-invites/project-invites.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { StorageModule } from './storage/storage.module.js';
import { UsersModule } from './users/users.module.js';
import { PrismaModule } from './shared/prisma/prisma.module.js';

@Module({
  imports: [
    PrismaModule,
    StorageModule,
    AuthModule,
    ActasDocumentsModule,
    ProjectInvitesModule,
    BillingModule,
    ProjectsModule,
    UsersModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: TenantScopeGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SubscriptionActiveGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TimeoutInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ResponseTransformInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RawBodyMiddleware)
      .forRoutes(
        { path: 'billing/webhooks/wompi', method: RequestMethod.POST },
        { path: 'webhooks/wompi', method: RequestMethod.POST },
      );

    consumer.apply(RequestLoggerMiddleware).forRoutes('*');
  }
}
