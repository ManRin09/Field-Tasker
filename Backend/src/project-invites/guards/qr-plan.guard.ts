import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { EntitlementsService } from '../../billing/application/services/entitlements.service.js';
import type { AuthenticatedRequest } from '../../core/types/authenticated-user.type.js';

@Injectable()
export class QrPlanGuard implements CanActivate {
  constructor(private readonly entitlementsService: EntitlementsService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const tenantId = request.user?.tenantId;

    if (!tenantId) {
      throw new ForbiddenException({
        code: 'PLAN_QR_NOT_ALLOWED',
        feature: 'canUseQrCheckIn',
        message: 'No se pudo identificar la empresa autenticada para validar el acceso a QR.',
      });
    }

    await this.entitlementsService.assertCanGenerateQr(tenantId);
    return true;
  }
}
