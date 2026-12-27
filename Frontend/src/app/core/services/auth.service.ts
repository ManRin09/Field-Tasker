import { HttpClient, HttpContext } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, of, shareReplay, type Observable } from 'rxjs';
import { API_BASE_URL } from '../config/api.config';
import { SKIP_AUTH_REDIRECT } from '../interceptors/http-context.tokens';
import {
  AuthProfileResponse,
  AuthSessionUser,
  normalizeUserRole,
  UserRole,
} from '../models/auth.model';

const LEGACY_STORAGE_KEYS = ['fieldtasker_access_token', 'fieldtasker_session_user'] as const;

/**
 * Manages authenticated user session in memory backed by an HttpOnly session cookie
 * (`fieldtasker_session`) issued by the backend. Never stores tokens or session data in localStorage.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  private readonly userSignal = signal<AuthSessionUser | null>(null);
  private readonly accessTokenSignal = signal<string | null>(null);
  private readonly hydratedSignal = signal<boolean>(false);
  private hydrateInFlight$: Observable<AuthSessionUser | null> | null = null;

  readonly currentUser = this.userSignal.asReadonly();
  readonly isHydrated = this.hydratedSignal.asReadonly();
  readonly isAuthenticated = computed(() => this.userSignal() !== null);

  constructor() {
    this.purgeLegacyLocalStorage();
  }

  isSessionActive(): boolean {
    return this.userSignal() !== null;
  }

  getCurrentUser(): AuthSessionUser | null {
    return this.userSignal();
  }

  getAccessToken(): string | null {
    return this.accessTokenSignal();
  }

  setSession(user: AuthSessionUser, accessToken?: string | null): void {
    this.purgeLegacyLocalStorage();
    this.userSignal.set(user);
    if (typeof accessToken === 'string' && accessToken.trim().length > 0) {
      this.accessTokenSignal.set(accessToken.trim());
    } else if (accessToken === null) {
      this.accessTokenSignal.set(null);
    }
    this.hydratedSignal.set(true);
  }

  /**
   * Hydrates the in-memory session (and in-memory Bearer token) from the backend HttpOnly cookie via GET /auth/me.
   * Deduplicates concurrent calls and returns immediately once hydrated.
   */
  hydrateSession(): Observable<AuthSessionUser | null> {
    if (this.hydratedSignal()) {
      return of(this.userSignal());
    }

    if (this.hydrateInFlight$) {
      return this.hydrateInFlight$;
    }

    const context = new HttpContext().set(SKIP_AUTH_REDIRECT, true);
    this.hydrateInFlight$ = this.http
      .get<unknown>(`${this.apiBaseUrl}/auth/me`, {
        withCredentials: true,
        context,
      })
      .pipe(
        map((raw) => this.extractProfileSession(raw)),
        catchError(() => of(null)),
        map((session) => {
          this.userSignal.set(session?.user ?? null);
          this.accessTokenSignal.set(session?.accessToken ?? null);
          this.hydratedSignal.set(true);
          return session?.user ?? null;
        }),
        finalize(() => {
          this.hydrateInFlight$ = null;
        }),
        shareReplay(1),
      );

    return this.hydrateInFlight$;
  }

  /**
   * Clears both the backend HttpOnly session cookie (POST /auth/logout) and in-memory state.
   */
  logout(): Observable<void> {
    this.clearSession();
    const context = new HttpContext().set(SKIP_AUTH_REDIRECT, true);
    return this.http
      .post<unknown>(
        `${this.apiBaseUrl}/auth/logout`,
        {},
        {
          withCredentials: true,
          context,
        },
      )
      .pipe(
        map(() => undefined),
        catchError(() => of(undefined)),
      );
  }

  clearSession(): void {
    this.userSignal.set(null);
    this.accessTokenSignal.set(null);
    this.hydratedSignal.set(true);
    this.hydrateInFlight$ = null;
    this.purgeLegacyLocalStorage();
  }

  resetHydrationState(): void {
    this.userSignal.set(null);
    this.accessTokenSignal.set(null);
    this.hydratedSignal.set(false);
    this.hydrateInFlight$ = null;
  }

  getDefaultRouteForRole(role?: UserRole | null): string {
    switch (role) {
      case 'ADMIN':
        return '/projects';
      case 'SUPERVISOR':
        return '/proyectos';
      case 'TECH':
        return '/campo';
      default:
        return '/';
    }
  }

  private extractProfileSession(
    raw: unknown,
  ): { readonly user: AuthSessionUser; readonly accessToken: string | null } | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return null;
    }

    const record = raw as Record<string, unknown>;
    const payload = (
      record['success'] === true && typeof record['data'] === 'object' && record['data'] !== null
        ? record['data']
        : record
    ) as Partial<AuthProfileResponse> & { readonly accessToken?: unknown };

    const role = normalizeUserRole(payload.role);
    if (
      typeof payload.userId !== 'string' ||
      typeof payload.tenantId !== 'string' ||
      typeof payload.email !== 'string' ||
      role === null
    ) {
      return null;
    }

    const accessToken =
      typeof payload.accessToken === 'string' && payload.accessToken.trim().length > 0
        ? payload.accessToken.trim()
        : null;

    return {
      user: {
        userId: payload.userId,
        tenantId: payload.tenantId,
        email: payload.email,
        role,
        fullName: typeof payload.fullName === 'string' ? payload.fullName : undefined,
      },
      accessToken,
    };
  }

  private purgeLegacyLocalStorage(): void {
    try {
      if (typeof localStorage !== 'undefined') {
        for (const key of LEGACY_STORAGE_KEYS) {
          localStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage errors in restricted browser contexts.
    }
  }
}
