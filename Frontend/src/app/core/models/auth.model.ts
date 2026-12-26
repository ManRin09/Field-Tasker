export type UserRole = 'ADMIN' | 'SUPERVISOR' | 'TECH';
export type AnyUserRoleInput = UserRole | 'TECHNICIAN';

export function normalizeUserRole(raw: unknown): UserRole | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const upper = raw.trim().toUpperCase();
  if (upper === 'TECHNICIAN' || upper === 'TECH') {
    return 'TECH';
  }
  if (upper === 'ADMIN' || upper === 'SUPERVISOR') {
    return upper;
  }
  return null;
}

export interface ProjectRolePermissions {
  readonly canCreateProject: boolean;
  readonly canEditProject: boolean;
  readonly canDeleteProject: boolean;
  readonly canManageSettings: boolean;
  readonly canManageCrewQr: boolean;
  readonly canViewCrewSection: boolean;
  readonly canManageBilling: boolean;
  readonly canAssignTasks: boolean;
  readonly canUpdateAssignedTaskStatus: boolean;
  readonly canUploadEvidence: boolean;
  readonly isTechnician: boolean;
}

export function resolveProjectPermissions(
  role: UserRole | null | undefined,
): ProjectRolePermissions {
  switch (role) {
    case 'ADMIN':
      return {
        canCreateProject: true,
        canEditProject: true,
        canDeleteProject: true,
        canManageSettings: true,
        canManageCrewQr: true,
        canViewCrewSection: true,
        canManageBilling: true,
        canAssignTasks: true,
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
        isTechnician: false,
      };
    case 'SUPERVISOR':
      return {
        canCreateProject: false,
        canEditProject: false,
        canDeleteProject: false,
        canManageSettings: false,
        canManageCrewQr: false,
        canViewCrewSection: true,
        canManageBilling: false,
        canAssignTasks: true,
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
        isTechnician: false,
      };
    case 'TECH':
      return {
        canCreateProject: false,
        canEditProject: false,
        canDeleteProject: false,
        canManageSettings: false,
        canManageCrewQr: false,
        canViewCrewSection: false,
        canManageBilling: false,
        canAssignTasks: false,
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
        isTechnician: true,
      };
    default:
      return {
        canCreateProject: false,
        canEditProject: false,
        canDeleteProject: false,
        canManageSettings: false,
        canManageCrewQr: false,
        canViewCrewSection: false,
        canManageBilling: false,
        canAssignTasks: false,
        canUpdateAssignedTaskStatus: false,
        canUploadEvidence: false,
        isTechnician: false,
      };
  }
}

export interface AuthSessionUser {
  readonly userId: string;
  readonly tenantId: string;
  readonly role: UserRole;
  readonly email: string;
  readonly fullName?: string;
}

export interface AuthProfileResponse {
  readonly userId: string;
  readonly tenantId: string;
  readonly fullName: string;
  readonly email: string;
  readonly phone: string;
  readonly role: UserRole;
  readonly isActive: boolean;
  readonly tenant: {
    readonly id: string;
    readonly name: string;
    readonly planCode: 'BASIC' | 'PRO' | 'PRO_PLUS' | null;
    readonly subscriptionStatus: string | null;
  };
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ApiSuccessEnvelope<T> {
  readonly success: true;
  readonly data: T;
  readonly timestamp: string;
}

export interface ApiErrorEnvelope {
  readonly success: false;
  readonly statusCode: number;
  readonly code?: string;
  readonly limit?: string;
  readonly feature?: string;
  readonly message: string | string[];
  readonly path?: string;
  readonly timestamp?: string;
  readonly requestId?: string | null;
}

export class ApiRequestError extends Error {
  readonly statusCode: number;
  readonly code: string | null;
  readonly limit: string | null;
  readonly feature: string | null;
  readonly messages: readonly string[];
  readonly path: string | null;
  readonly requestId: string | null;
  readonly originalError: unknown;

  constructor(params: {
    statusCode: number;
    code?: string | null;
    limit?: string | null;
    feature?: string | null;
    message: string;
    messages?: readonly string[];
    path?: string | null;
    requestId?: string | null;
    originalError?: unknown;
  }) {
    super(params.message);
    this.name = 'ApiRequestError';
    this.statusCode = params.statusCode;
    this.code = params.code ?? null;
    this.limit = params.limit ?? null;
    this.feature = params.feature ?? null;
    this.messages = params.messages ?? [params.message];
    this.path = params.path ?? null;
    this.requestId = params.requestId ?? null;
    this.originalError = params.originalError;
  }
}

export function isEntitlementApiError(error: unknown): error is ApiRequestError {
  return (
    error instanceof ApiRequestError &&
    error.statusCode === 403 &&
    (error.code === 'PLAN_LIMIT_REACHED' || error.code === 'FEATURE_NOT_AVAILABLE')
  );
}
