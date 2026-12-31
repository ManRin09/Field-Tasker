import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../../../core/types/authenticated-user.type.js';
import { EntitlementsService } from '../../application/services/entitlements.service.js';
import type { PlanFeatureKey } from '../../domain/constants/plan-limits.js';

export const REQUIRED_FEATURE_KEY = 'requiredPlanFeature';

/**
 * Declares that an endpoint requires a specific plan feature flag
 * (e.g. `canExportPdf`, `canUseQrCheckIn`, `canConnectGoogleDrive`, `customBranding`).
 */
export const RequireFeature = (feature: PlanFeatureKey) =>
  SetMetadata(REQUIRED_FEATURE_KEY, feature);

@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly entitlementsService: EntitlementsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<PlanFeatureKey>(
      REQUIRED_FEATURE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!feature) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const tenantId = request.user?.tenantId;

    if (!tenantId) {
      throw new ForbiddenException({
        code: 'FEATURE_NOT_AVAILABLE',
        feature,
        message: 'No se pudo identificar la organización para validar el plan.',
      });
    }

    await this.entitlementsService.assertFeatureEnabled(tenantId, feature);
    return true;
  }
}
