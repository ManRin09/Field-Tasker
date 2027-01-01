export type TenantUserRole = 'ADMIN' | 'SUPERVISOR' | 'TECH';

export type UserFilterTab = 'ALL' | 'SUPERVISOR' | 'TECH' | 'ACTIVE' | 'INACTIVE';

export interface UserAssignedProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isActive?: boolean;
}

export interface TenantUser {
  readonly id: string;
  readonly tenantId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: TenantUserRole;
  readonly isActive: boolean;
  readonly assignedProjects: readonly UserAssignedProject[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PaginatedTenantUsers {
  readonly items: readonly TenantUser[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly totalPages: number;
  readonly projects?: readonly UserAssignedProject[];
}

export interface CreateTenantUserPayload {
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly password: string;
  readonly role: Exclude<TenantUserRole, 'ADMIN'>;
  readonly isActive?: boolean;
}

export interface UpdateTenantUserPayload {
  readonly fullName?: string;
  readonly phone?: string;
  readonly role?: TenantUserRole;
  readonly isActive?: boolean;
  readonly password?: string;
}

export function extractUserInitials(fullName: string | null | undefined): string {
  const parts = (fullName ?? '')
    .trim()
    .split(/\s+/)
    .filter((segment) => segment.length > 0);
  if (parts.length === 0) {
    return 'FT';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export function formatUserRoleLabel(role: TenantUserRole): string {
  switch (role) {
    case 'ADMIN':
      return 'Administrador';
    case 'SUPERVISOR':
      return 'Supervisor';
    case 'TECH':
      return 'Técnico';
  }
}
