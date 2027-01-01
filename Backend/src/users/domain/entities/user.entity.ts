export const USER_ROLES = ['ADMIN', 'SUPERVISOR', 'TECH'] as const;

export type DomainUserRole = (typeof USER_ROLES)[number];

export function normalizeUserRole(rawRole: unknown): DomainUserRole | null {
  if (typeof rawRole !== 'string') {
    return null;
  }

  const normalized = rawRole.trim().toUpperCase();
  if (
    normalized === 'ADMIN' ||
    normalized === 'SUPERVISOR' ||
    normalized === 'TECH'
  ) {
    return normalized;
  }

  return null;
}

export interface AuthenticatedActor {
  readonly userId: string;
  readonly tenantId: string;
  readonly role: DomainUserRole;
  readonly email: string;
}

export interface UserAssignedProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isActive?: boolean;
}

export interface UserProps {
  readonly id: string;
  readonly tenantId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: DomainUserRole;
  readonly isActive: boolean;
  readonly assignedProjects?: readonly UserAssignedProject[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export class UserEntity {
  public readonly id: string;
  public readonly tenantId: string;
  public readonly fullName: string;
  public readonly email: string;
  public readonly phone: string;
  public readonly role: DomainUserRole;
  public readonly isActive: boolean;
  public readonly assignedProjects: readonly UserAssignedProject[];
  public readonly createdAt: Date;
  public readonly updatedAt: Date;

  private constructor(props: UserProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.fullName = props.fullName;
    this.email = props.email;
    this.phone = props.phone;
    this.role = props.role;
    this.isActive = props.isActive;
    this.assignedProjects = props.assignedProjects ?? [];
    this.createdAt = props.createdAt;
    this.updatedAt = props.updatedAt;
  }

  static rehydrate(props: UserProps): UserEntity {
    return new UserEntity(props);
  }
}
