import type { DomainUserRole } from '../../domain/entities/user.entity.js';

export interface CreateUserDto {
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly password: string;
  readonly role: DomainUserRole;
  readonly isActive?: boolean;
}

export interface ListUsersDto {
  readonly page: number;
  readonly limit: number;
  readonly role?: DomainUserRole;
  readonly isActive?: boolean;
  readonly projectId?: string;
}

export interface UpdateUserDto {
  readonly fullName?: string;
  readonly phone?: string;
  readonly role?: DomainUserRole;
  readonly isActive?: boolean;
  readonly password?: string;
}

export interface UserAssignedProjectDto {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isActive?: boolean;
}

export interface UserResponseDto {
  readonly id: string;
  readonly tenantId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: DomainUserRole;
  readonly isActive: boolean;
  readonly assignedProjects: readonly UserAssignedProjectDto[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PaginatedUsersResponseDto {
  readonly items: readonly UserResponseDto[];
  readonly total: number;
  readonly page: number;
  readonly limit: number;
  readonly totalPages: number;
  readonly projects?: readonly UserAssignedProjectDto[];
}
