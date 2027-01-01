export type UserRole = 'ADMIN' | 'SUPERVISOR' | 'TECH';
export type AnyUserRoleInput =
  | UserRole
  | 'ADMINISTRADOR'
  | 'TECHNICIAN'
  | 'TECNICO'
  | 'TÉCNICO'
  | string;

const ROLE_ALIAS_MAP: Readonly<Record<string, UserRole>> = {
  ADMIN: 'ADMIN',
  ADMINISTRADOR: 'ADMIN',
  ADMINISTRATOR: 'ADMIN',
  SUPERVISOR: 'SUPERVISOR',
  TECH: 'TECH',
  TECHNICIAN: 'TECH',
  TECNICO: 'TECH',
};

export function normalizeUserRole(raw: unknown): UserRole | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return ROLE_ALIAS_MAP[normalized] ?? null;
}

export interface ProjectRolePermissions {
  readonly canCreateProject: boolean;
  readonly canEditProject: boolean;
  readonly canDeleteProject: boolean;
  readonly canManageSettings: boolean;
  readonly canManageCrewQr: boolean;
  readonly canViewSummary: boolean;
  readonly canViewCrewSection: boolean;
  readonly canManageMembers: boolean;
  readonly canManageBilling: boolean;
  readonly canAssignTasks: boolean;
  readonly canEditTasks: boolean;
  readonly canDeleteTask: boolean;
  readonly canRespondToTasks: boolean;
  readonly canUpdateAssignedTaskStatus: boolean;
  readonly canUploadEvidence: boolean;
  readonly isTechnician: boolean;
}

export function resolveProjectPermissions(
  role: AnyUserRoleInput | null | undefined,
): ProjectRolePermissions {
  switch (normalizeUserRole(role)) {
    case 'ADMIN':
      return {
        canCreateProject: true,
        canEditProject: true,
        canDeleteProject: true,
        canManageSettings: true,
        canManageCrewQr: true,
        canViewSummary: true,
        canViewCrewSection: true,
        canManageMembers: true,
        canManageBilling: true,
        canAssignTasks: true,
        canEditTasks: true,
        canDeleteTask: true,
        canRespondToTasks: true,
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
        canViewSummary: true,
        canViewCrewSection: false,
        canManageMembers: false,
        canManageBilling: false,
        canAssignTasks: true,
        canEditTasks: true,
        canDeleteTask: true,
        canRespondToTasks: true,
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
        canViewSummary: false,
        canViewCrewSection: false,
        canManageMembers: false,
        canManageBilling: false,
        canAssignTasks: false,
        canEditTasks: false,
        canDeleteTask: false,
        canRespondToTasks: true,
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
        canViewSummary: false,
        canViewCrewSection: false,
        canManageMembers: false,
        canManageBilling: false,
        canAssignTasks: false,
        canEditTasks: false,
        canDeleteTask: false,
        canRespondToTasks: false,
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
    readonly planCode: 'LITE' | 'PRO' | 'PRO_PLUS' | null;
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

export type DowngradeBlockReason =
  | {
      readonly type: 'TECHNICIANS';
      readonly current: number;
      readonly limit: number;
      readonly excess: number;
      readonly message: string;
    }
  | {
      readonly type: 'STORAGE';
      readonly currentBytes: number;
      readonly limitBytes: number;
      readonly excessBytes: number;
      readonly message: string;
    };

export interface ApiErrorEnvelope {
  readonly success: false;
  readonly statusCode: number;
  readonly code?: string;
  readonly limit?: string;
  readonly feature?: string;
  readonly role?: string;
  readonly isAdmin?: boolean;
  readonly expiresAt?: string | null;
  readonly reasons?: readonly DowngradeBlockReason[];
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
  readonly role: string | null;
  readonly isAdmin: boolean | null;
  readonly expiresAt: string | null;
  readonly reasons: readonly DowngradeBlockReason[];
  readonly messages: readonly string[];
  readonly path: string | null;
  readonly requestId: string | null;
  readonly originalError: unknown;

  constructor(params: {
    statusCode: number;
    code?: string | null;
    limit?: string | null;
    feature?: string | null;
    role?: string | null;
    isAdmin?: boolean | null;
    expiresAt?: string | null;
    reasons?: readonly DowngradeBlockReason[];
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
    this.role = params.role ?? null;
    this.isAdmin = params.isAdmin ?? null;
    this.expiresAt = params.expiresAt ?? null;
    this.reasons = params.reasons ?? [];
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
    (error.code === 'PLAN_LIMIT_REACHED' ||
      error.code === 'FEATURE_NOT_AVAILABLE' ||
      error.code === 'PLAN_QR_NOT_ALLOWED')
  );
}
