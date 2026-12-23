import { computed, Injectable, signal } from '@angular/core';
import { AuthSessionUser, UserRole } from '../models/auth.model';

const ACCESS_TOKEN_STORAGE_KEY = 'fieldtasker_access_token';
const SESSION_USER_STORAGE_KEY = 'fieldtasker_session_user';
const VALID_ROLES: ReadonlySet<string> = new Set<UserRole>(['ADMIN', 'SUPERVISOR', 'TECH']);

interface DecodedJwtPayload {
  readonly sub?: unknown;
  readonly userId?: unknown;
  readonly tenantId?: unknown;
  readonly role?: unknown;
  readonly email?: unknown;
  readonly exp?: unknown;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly tokenSignal = signal<string | null>(this.readStorage(ACCESS_TOKEN_STORAGE_KEY));
  private readonly userSignal = signal<AuthSessionUser | null>(this.readStoredUser());

  readonly token = this.tokenSignal.asReadonly();
  readonly currentUser = computed<AuthSessionUser | null>(() => {
    const validToken = this.getValidToken();
    if (!validToken) {
      return null;
    }
    return this.userSignal() ?? this.extractUserFromToken(validToken);
  });
  readonly isAuthenticated = computed(() => this.currentUser() !== null);

  getValidToken(): string | null {
    const rawToken = this.tokenSignal();
    if (!rawToken) {
      return null;
    }

    if (this.isTokenExpired(rawToken)) {
      this.clearSession();
      return null;
    }

    return rawToken;
  }

  isSessionActive(): boolean {
    return this.getValidToken() !== null && this.getCurrentUser() !== null;
  }

  getCurrentUser(): AuthSessionUser | null {
    const validToken = this.getValidToken();
    if (!validToken) {
      return null;
    }
    return this.userSignal() ?? this.extractUserFromToken(validToken);
  }

  setSession(token: string, user?: AuthSessionUser): void {
    const resolvedUser = user ?? this.extractUserFromToken(token);
    this.tokenSignal.set(token);
    this.userSignal.set(resolvedUser);
    this.writeStorage(ACCESS_TOKEN_STORAGE_KEY, token);

    if (resolvedUser) {
      this.writeStorage(SESSION_USER_STORAGE_KEY, JSON.stringify(resolvedUser));
    } else {
      this.removeStorage(SESSION_USER_STORAGE_KEY);
    }
  }

  clearSession(): void {
    this.tokenSignal.set(null);
    this.userSignal.set(null);
    this.removeStorage(ACCESS_TOKEN_STORAGE_KEY);
    this.removeStorage(SESSION_USER_STORAGE_KEY);
  }

  getDefaultRouteForRole(role?: UserRole | null): string {
    switch (role) {
      case 'ADMIN':
        return '/admin';
      case 'SUPERVISOR':
        return '/proyectos';
      case 'TECH':
        return '/campo';
      default:
        return '/';
    }
  }

  private isTokenExpired(token: string): boolean {
    const payload = this.decodeJwtPayload(token);
    if (!payload) {
      return true;
    }
    if (typeof payload.exp !== 'number') {
      return false;
    }
    const nowSeconds = Math.floor(Date.now() / 1000);
    return payload.exp <= nowSeconds;
  }

  private extractUserFromToken(token: string): AuthSessionUser | null {
    const payload = this.decodeJwtPayload(token);
    if (!payload) {
      return null;
    }

    const userId =
      typeof payload.sub === 'string'
        ? payload.sub
        : typeof payload.userId === 'string'
          ? payload.userId
          : null;
    const tenantId = typeof payload.tenantId === 'string' ? payload.tenantId : null;
    const role =
      typeof payload.role === 'string' && VALID_ROLES.has(payload.role)
        ? (payload.role as UserRole)
        : null;
    const email = typeof payload.email === 'string' ? payload.email : null;

    if (!userId || !tenantId || !role || !email) {
      return null;
    }

    return { userId, tenantId, role, email };
  }

  private decodeJwtPayload(token: string): DecodedJwtPayload | null {
    const segments = token.split('.');
    if (segments.length !== 3) {
      return null;
    }

    try {
      const base64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
      const json = atob(padded);
      const parsed: unknown = JSON.parse(json);
      if (typeof parsed !== 'object' || parsed === null) {
        return null;
      }
      return parsed as DecodedJwtPayload;
    } catch {
      return null;
    }
  }

  private readStoredUser(): AuthSessionUser | null {
    const raw = this.readStorage(SESSION_USER_STORAGE_KEY);
    if (!raw) {
      return null;
    }

    try {
      const parsed = JSON.parse(raw) as Partial<AuthSessionUser>;
      if (
        typeof parsed.userId === 'string' &&
        typeof parsed.tenantId === 'string' &&
        typeof parsed.email === 'string' &&
        typeof parsed.role === 'string' &&
        VALID_ROLES.has(parsed.role)
      ) {
        return {
          userId: parsed.userId,
          tenantId: parsed.tenantId,
          email: parsed.email,
          role: parsed.role as UserRole,
          fullName: typeof parsed.fullName === 'string' ? parsed.fullName : undefined,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  private readStorage(key: string): string | null {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(key, value);
      }
    } catch {
      // Ignore storage errors in restricted browser contexts.
    }
  }

  private removeStorage(key: string): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors in restricted browser contexts.
    }
  }
}
