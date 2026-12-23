export type UserRole = 'ADMIN' | 'SUPERVISOR' | 'TECH';

export interface AuthSessionUser {
  readonly userId: string;
  readonly tenantId: string;
  readonly role: UserRole;
  readonly email: string;
  readonly fullName?: string;
}

export interface ApiSuccessEnvelope<T> {
  readonly success: true;
  readonly data: T;
  readonly timestamp: string;
}

export interface ApiErrorEnvelope {
  readonly success: false;
  readonly statusCode: number;
  readonly message: string | string[];
  readonly path?: string;
  readonly timestamp?: string;
  readonly requestId?: string | null;
}

export class ApiRequestError extends Error {
  readonly statusCode: number;
  readonly messages: readonly string[];
  readonly path: string | null;
  readonly requestId: string | null;
  readonly originalError: unknown;

  constructor(params: {
    statusCode: number;
    message: string;
    messages?: readonly string[];
    path?: string | null;
    requestId?: string | null;
    originalError?: unknown;
  }) {
    super(params.message);
    this.name = 'ApiRequestError';
    this.statusCode = params.statusCode;
    this.messages = params.messages ?? [params.message];
    this.path = params.path ?? null;
    this.requestId = params.requestId ?? null;
    this.originalError = params.originalError;
  }
}
