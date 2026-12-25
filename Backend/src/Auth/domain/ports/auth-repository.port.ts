import type { AuthUserEntity } from '../entities/auth-user.entity.js';

export const AUTH_REPOSITORY_PORT = Symbol('AUTH_REPOSITORY_PORT');

export interface AuthRepositoryPort {
  findByEmailWithTenant(email: string): Promise<AuthUserEntity | null>;
  findByIdInTenantWithTenant(
    userId: string,
    tenantId: string,
  ): Promise<AuthUserEntity | null>;
  updatePasswordHashInTenant(
    userId: string,
    tenantId: string,
    passwordHash: string,
  ): Promise<Date | null>;
}
