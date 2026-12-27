import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

const TENANT_FIELD_KEYS: ReadonlySet<string> = new Set([
  'tenantId',
  'tenant_id',
  'companyId',
  'company_id',
  'empresaId',
  'empresa_id',
]);
const MAX_INSPECTION_DEPTH = 5;

@Injectable()
export class TenantScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const tenantId = request.user?.tenantId;

    if (!tenantId) {
      throw new ForbiddenException(
        'Contexto de tenant no disponible para la solicitud.',
      );
    }

    this.assertNoCrossTenantInjection(request.body, tenantId, 0);
    this.assertNoCrossTenantInjection(request.query, tenantId, 0);
    this.assertNoCrossTenantInjection(request.params, tenantId, 0);

    return true;
  }

  private assertNoCrossTenantInjection(
    source: unknown,
    expectedTenantId: string,
    depth: number,
  ): void {
    if (
      depth > MAX_INSPECTION_DEPTH ||
      typeof source !== 'object' ||
      source === null
    ) {
      return;
    }

    if (Array.isArray(source)) {
      for (const item of source) {
        this.assertNoCrossTenantInjection(item, expectedTenantId, depth + 1);
      }
      return;
    }

    const record = source as Record<string, unknown>;
    for (const [key, value] of Object.entries(record)) {
      if (TENANT_FIELD_KEYS.has(key)) {
        if (value !== undefined && value !== null) {
          if (typeof value !== 'string') {
            throw new ForbiddenException(
              'No está permitido operar sobre un tenant distinto al autenticado.',
            );
          }
          if (value.trim().length > 0 && value.trim() !== expectedTenantId) {
            throw new ForbiddenException(
              'No está permitido operar sobre un tenant distinto al autenticado.',
            );
          }
        }
      } else if (typeof value === 'object' && value !== null) {
        this.assertNoCrossTenantInjection(value, expectedTenantId, depth + 1);
      }
    }
  }
}
