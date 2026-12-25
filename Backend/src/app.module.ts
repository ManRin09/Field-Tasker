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
import { BillingModule } from './modules/billing/billing.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { PrismaModule } from './shared/prisma/prisma.module.js';

@Module({
  imports: [PrismaModule, AuthModule, BillingModule, UsersModule],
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
      .forRoutes({ path: 'webhooks/wompi', method: RequestMethod.POST });

    consumer.apply(RequestLoggerMiddleware).forRoutes('*');
  }
}
