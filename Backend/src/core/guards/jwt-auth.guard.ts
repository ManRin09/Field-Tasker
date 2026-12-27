import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import {
  AUTH_SESSION_COOKIE_NAME,
  parseCookieHeader,
} from '../../Auth/infrastructure/security/auth-cookie.util.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';
import { normalizeUserRole } from '../utils/role-normalizer.util.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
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

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractAuthToken(request);
    if (!token) {
      throw new UnauthorizedException(
        'Token de autenticación no proporcionado.',
      );
    }

    const secret = process.env['JWT_SECRET']?.trim();
    if (!secret) {
      throw new UnauthorizedException(
        'Configuración de autenticación no disponible.',
      );
    }

    const payload = this.verifyToken(token, secret);
    const userId = this.extractSub(payload);
    const tokenTenantId = this.extractTenantId(payload);
    const tokenRole = this.extractNormalizedRole(payload);

    if (!userId || !tokenTenantId || !tokenRole) {
      throw new UnauthorizedException(
        'El token de autenticación debe incluir sub, tenantId y role válidos.',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        tenantId: true,
        role: true,
        email: true,
        isActive: true,
        tenant: {
          select: {
            subscription: {
              select: {
                status: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Usuario no encontrado o inactivo.');
    }

    if (
      user.tenant &&
      user.tenant.subscription !== undefined &&
      user.tenant.subscription !== null &&
      user.tenant.subscription.status !== 'ACTIVE'
    ) {
      throw new UnauthorizedException(
        'La suscripción de la empresa no se encuentra activa.',
      );
    }

    if (tokenTenantId !== user.tenantId) {
      throw new UnauthorizedException(
        'El token no coincide con el tenant del usuario.',
      );
    }

    if (tokenRole !== user.role) {
      throw new UnauthorizedException(
        'El rol del token no coincide con el estado actual.',
      );
    }

    request.user = {
      userId: user.id,
      tenantId: user.tenantId,
      role: user.role,
      email: user.email,
    };

    return true;
  }

  private extractAuthToken(request: AuthenticatedRequest): string | null {
    const authHeader = request.header('authorization');
    if (authHeader) {
      const [scheme, token] = authHeader.trim().split(/\s+/);
      if (scheme && scheme.toLowerCase() === 'bearer' && token) {
        return token;
      }
      return null;
    }

    const cookieToken = parseCookieHeader(
      request.header('cookie'),
      AUTH_SESSION_COOKIE_NAME,
    );
    if (cookieToken) {
      return cookieToken;
    }

    return null;
  }

  private verifyToken(token: string, secret: string): JwtPayload {
    try {
      const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
      if (typeof decoded !== 'object' || decoded === null) {
        throw new UnauthorizedException('Token de autenticación inválido.');
      }
      return decoded;
    } catch {
      throw new UnauthorizedException(
        'Token de autenticación inválido o expirado.',
      );
    }
  }

  private extractSub(payload: JwtPayload): string | null {
    const rawSub = payload.sub ?? payload['userId'];
    if (typeof rawSub === 'string' && rawSub.trim().length > 0) {
      return rawSub.trim();
    }
    return null;
  }

  private extractTenantId(payload: JwtPayload): string | null {
    const rawTenantId =
      payload['tenantId'] ?? payload['company_id'] ?? payload['companyId'];
    if (typeof rawTenantId === 'string' && rawTenantId.trim().length > 0) {
      return rawTenantId.trim();
    }
    return null;
  }

  private extractNormalizedRole(payload: JwtPayload): UserRole | null {
    return normalizeUserRole(payload['role']);
  }
}
