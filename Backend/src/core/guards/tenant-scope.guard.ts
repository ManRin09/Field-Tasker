import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

const TENANT_FIELD_KEYS = [
  'tenantId',
  'tenant_id',
  'empresaId',
  'empresa_id',
] as const;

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

    this.assertNoCrossTenantInjection(request.body, tenantId);
    this.assertNoCrossTenantInjection(request.query, tenantId);
    this.assertNoCrossTenantInjection(request.params, tenantId);

    return true;
  }

  private assertNoCrossTenantInjection(
    source: unknown,
    expectedTenantId: string,
  ): void {
    if (
      typeof source !== 'object' ||
      source === null ||
      Array.isArray(source)
    ) {
      return;
    }

    const record = source as Record<string, unknown>;
    for (const key of TENANT_FIELD_KEYS) {
      const value = record[key];
      if (
        typeof value === 'string' &&
        value.trim().length > 0 &&
        value.trim() !== expectedTenantId
      ) {
        throw new ForbiddenException(
          'No está permitido operar sobre un tenant distinto al autenticado.',
        );
      }
    }
  }
}
