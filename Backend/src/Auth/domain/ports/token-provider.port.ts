import type { AuthUserRole } from '../entities/auth-user.entity.js';

export const TOKEN_PROVIDER_PORT = Symbol('TOKEN_PROVIDER_PORT');

export interface AccessTokenPayload {
  readonly sub: string;
  readonly email: string;
  readonly tenantId: string;
  readonly role: AuthUserRole;
}

export interface SignedAccessToken {
  readonly accessToken: string;
  readonly tokenType: 'Bearer';
  readonly expiresIn: string;
}

export interface TokenProviderPort {
  signAccessToken(payload: AccessTokenPayload): SignedAccessToken;
  verifyAccessToken(token: string): AccessTokenPayload | null;
}
