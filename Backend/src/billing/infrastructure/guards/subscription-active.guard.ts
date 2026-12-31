import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SubscriptionStatus } from '@prisma/client';
import { ALLOW_EXPIRED_SUBSCRIPTION_KEY } from '../../../core/decorators/allow-expired-subscription.decorator.js';
import { IS_PUBLIC_KEY } from '../../../core/decorators/public.decorator.js';
import type { AuthenticatedRequest } from '../../../core/types/authenticated-user.type.js';
import { normalizeUserRole } from '../../../core/utils/role-normalizer.util.js';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';

@Injectable()
export class SubscriptionActiveGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const allowExpired = this.reflector.getAllAndOverride<boolean>(
      ALLOW_EXPIRED_SUBSCRIPTION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (allowExpired) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user?.tenantId) {
      return true;
    }

    const subscription = await this.prisma.subscription.findUnique({
      where: { tenantId: user.tenantId },
      select: {
        status: true,
        currentPeriodEnd: true,
        planCode: true,
      },
    });

    const isExpiredByDate =
      subscription?.currentPeriodEnd !== null &&
      subscription?.currentPeriodEnd !== undefined &&
      subscription.currentPeriodEnd.getTime() < Date.now();

    if (
      !subscription ||
      subscription.status !== SubscriptionStatus.ACTIVE ||
      isExpiredByDate
    ) {
      const normalizedRole = normalizeUserRole(user.role) ?? 'TECH';
      const isAdmin = normalizedRole === 'ADMIN';

      throw new ForbiddenException({
        code: 'SUBSCRIPTION_EXPIRED',
        role: normalizedRole,
        isAdmin,
        expiresAt: subscription?.currentPeriodEnd?.toISOString() ?? null,
        message: isAdmin
          ? 'Tu suscripción se encuentra vencida. Renueva tu plan para reactivar tus proyectos, actas y almacenamiento.'
          : 'No puedes acceder a este proyecto porque la suscripción del administrador se encuentra vencida. Contacta al administrador de tu empresa para reactivar el acceso.',
      });
    }

    return true;
  }
}
