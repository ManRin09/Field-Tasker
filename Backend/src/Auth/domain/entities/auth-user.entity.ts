export const AUTH_USER_ROLES = ['ADMIN', 'SUPERVISOR', 'TECH'] as const;
export type AuthUserRole = (typeof AUTH_USER_ROLES)[number];

export type AuthPlanCode = 'BASIC' | 'PRO' | 'PRO_PLUS';
export type AuthSubscriptionStatus =
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'CANCELED'
  | 'EXPIRED';

export interface AuthTenantContext {
  readonly id: string;
  readonly name: string;
  readonly planCode: AuthPlanCode | null;
  readonly subscriptionStatus: AuthSubscriptionStatus | null;
  readonly isActive: boolean;
}

export interface AuthUserProps {
  readonly id: string;
  readonly tenantId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly passwordHash: string;
  readonly role: AuthUserRole;
  readonly isActive: boolean;
  readonly tenant: AuthTenantContext;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AuthenticatedAuthActor {
  readonly userId: string;
  readonly tenantId: string;
  readonly role: AuthUserRole;
  readonly email: string;
}

export class AuthUserEntity {
  private constructor(private readonly props: AuthUserProps) {}

  static rehydrate(props: AuthUserProps): AuthUserEntity {
    return new AuthUserEntity({
      ...props,
      email: props.email.trim().toLowerCase(),
      fullName: props.fullName.trim(),
      phone: props.phone.trim(),
    });
  }

  get id(): string {
    return this.props.id;
  }

  get tenantId(): string {
    return this.props.tenantId;
  }

  get fullName(): string {
    return this.props.fullName;
  }

  get email(): string {
    return this.props.email;
  }

  get phone(): string {
    return this.props.phone;
  }

  get passwordHash(): string {
    return this.props.passwordHash;
  }

  get role(): AuthUserRole {
    return this.props.role;
  }

  get isActive(): boolean {
    return this.props.isActive;
  }

  get tenant(): AuthTenantContext {
    return this.props.tenant;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  get updatedAt(): Date {
    return this.props.updatedAt;
  }
}
