import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

const VALID_ROLES: ReadonlySet<string> = new Set<UserRole>([
  'ADMIN',
  'SUPERVISOR',
  'TECH',
]);

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const rawRole = request.user?.role;
    const upperRole =
      typeof rawRole === 'string' ? rawRole.trim().toUpperCase() : null;
    const normalizedRole = upperRole === 'TECHNICIAN' ? 'TECH' : upperRole;

    if (!normalizedRole || !VALID_ROLES.has(normalizedRole)) {
      throw new ForbiddenException(
        'No tienes permisos suficientes para acceder a este recurso.',
      );
    }

    const normalizedRequired = requiredRoles.map((role) => {
      const upper = role.trim().toUpperCase();
      return upper === 'TECHNICIAN' ? 'TECH' : upper;
    });
    if (!normalizedRequired.includes(normalizedRole)) {
      throw new ForbiddenException(
        'No tienes permisos suficientes para acceder a este recurso.',
      );
    }

    return true;
  }
}
