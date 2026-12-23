import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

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
    const token = this.extractBearerToken(request);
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
    const userId = this.extractUserId(payload);
    if (!userId) {
      throw new UnauthorizedException(
        'El token de autenticación no contiene un usuario válido.',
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
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Usuario no encontrado o inactivo.');
    }

    const tokenTenantId =
      typeof payload['tenantId'] === 'string' ? payload['tenantId'] : null;
    if (tokenTenantId && tokenTenantId !== user.tenantId) {
      throw new UnauthorizedException(
        'El token no coincide con el tenant del usuario.',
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

  private extractBearerToken(request: AuthenticatedRequest): string | null {
    const authHeader = request.header('authorization');
    if (!authHeader) {
      return null;
    }

    const [scheme, token] = authHeader.trim().split(/\s+/);
    if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
      return null;
    }

    return token;
  }

  private verifyToken(token: string, secret: string): JwtPayload {
    try {
      const decoded = jwt.verify(token, secret);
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

  private extractUserId(payload: JwtPayload): string | null {
    if (typeof payload.sub === 'string' && payload.sub.trim().length > 0) {
      return payload.sub.trim();
    }
    if (
      typeof payload['userId'] === 'string' &&
      payload['userId'].trim().length > 0
    ) {
      return payload['userId'].trim();
    }
    return null;
  }
}
