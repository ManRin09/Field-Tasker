import { Injectable } from '@nestjs/common';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import {
  AUTH_USER_ROLES,
  type AuthUserRole,
} from '../../domain/entities/auth-user.entity.js';
import { AuthConfigurationError } from '../../domain/errors/auth-domain.errors.js';
import type {
  AccessTokenPayload,
  SignedAccessToken,
  TokenProviderPort,
} from '../../domain/ports/token-provider.port.js';

const DEFAULT_JWT_EXPIRES_IN = '8h';
const VALID_ROLES: ReadonlySet<string> = new Set<AuthUserRole>(AUTH_USER_ROLES);

@Injectable()
export class JwtTokenStrategy implements TokenProviderPort {
  signAccessToken(payload: AccessTokenPayload): SignedAccessToken {
    const secret = this.requireSecret();
    const expiresIn =
      process.env['JWT_EXPIRES_IN']?.trim() || DEFAULT_JWT_EXPIRES_IN;
    const normalizedRole = this.normalizeRole(payload.role);
    if (!normalizedRole) {
      throw new AuthConfigurationError('Rol de usuario inválido para JWT.');
    }

    const signOptions: SignOptions = {
      algorithm: 'HS256',
      expiresIn: expiresIn as SignOptions['expiresIn'],
    };

    const accessToken = jwt.sign(
      {
        sub: payload.sub.trim(),
        email: payload.email.trim().toLowerCase(),
        tenantId: payload.tenantId.trim(),
        role: normalizedRole,
      },
      secret,
      signOptions,
    );

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
    };
  }

  verifyAccessToken(token: string): AccessTokenPayload | null {
    const secret = process.env['JWT_SECRET']?.trim();
    if (!secret) {
      return null;
    }

    try {
      const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
      if (typeof decoded !== 'object' || decoded === null) {
        return null;
      }

      return this.extractPayload(decoded);
    } catch {
      return null;
    }
  }

  private extractPayload(payload: JwtPayload): AccessTokenPayload | null {
    const sub =
      typeof payload.sub === 'string' && payload.sub.trim().length > 0
        ? payload.sub.trim()
        : null;
    const rawEmail = payload['email'];
    const email =
      typeof rawEmail === 'string' && rawEmail.trim().length > 0
        ? rawEmail.trim().toLowerCase()
        : null;
    const rawTenantId = payload['tenantId'];
    const tenantId =
      typeof rawTenantId === 'string' && rawTenantId.trim().length > 0
        ? rawTenantId.trim()
        : null;
    const role = this.normalizeRole(payload['role']);

    if (!sub || !email || !tenantId || !role) {
      return null;
    }

    return { sub, email, tenantId, role };
  }

  private normalizeRole(rawRole: unknown): AuthUserRole | null {
    if (typeof rawRole !== 'string') {
      return null;
    }
    const normalized = rawRole.trim().toUpperCase();
    return VALID_ROLES.has(normalized) ? (normalized as AuthUserRole) : null;
  }

  private requireSecret(): string {
    const secret = process.env['JWT_SECRET']?.trim();
    if (!secret) {
      throw new AuthConfigurationError(
        'Configuración de autenticación no disponible: falta JWT_SECRET.',
      );
    }
    return secret;
  }
}
