import type {
  AuthPlanCode,
  AuthSubscriptionStatus,
  AuthUserRole,
} from '../../domain/entities/auth-user.entity.js';

export interface LoginInputDto {
  readonly email: string;
  readonly password: string;
}

export interface AuthTenantProfileDto {
  readonly id: string;
  readonly name: string;
  readonly planCode: AuthPlanCode | null;
  readonly subscriptionStatus: AuthSubscriptionStatus | null;
}

export interface AuthProfileResponseDto {
  readonly userId: string;
  readonly tenantId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: AuthUserRole;
  readonly isActive: boolean;
  readonly tenant: AuthTenantProfileDto;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LoginResponseDto {
  readonly accessToken: string;
  readonly tokenType: 'Bearer';
  readonly expiresIn: string;
  readonly user: AuthProfileResponseDto;
}

export interface ChangePasswordInputDto {
  readonly currentPassword: string;
  readonly newPassword: string;
}

export interface ChangePasswordResponseDto {
  readonly updated: true;
  readonly updatedAt: string;
}
