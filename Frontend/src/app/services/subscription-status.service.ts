import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, of, tap, type Observable } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.config';
import { HANDLE_FORBIDDEN_INLINE, SKIP_AUTH_REDIRECT } from '../core/interceptors/http-context.tokens';
import { buildDismissalSignature, SubscriptionStatus } from '../models/subscription-status.model';

export const SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY =
  'fieldtasker_subscription_expiry_dismissed_v1';

const VALID_PLAN_CODES = new Set(['LITE', 'BASIC', 'PRO', 'PRO_PLUS']);
const VALID_SUBSCRIPTION_STATUSES = new Set(['ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED', 'NONE']);

function readDismissedSignatureFromSession(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') {
      return null;
    }
    const stored = sessionStorage.getItem(SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY)?.trim();
    return stored && stored.length > 0 ? stored : null;
  } catch {
    return null;
  }
}

function writeDismissedSignatureToSession(signature: string | null): void {
  try {
    if (typeof sessionStorage === 'undefined') {
      return;
    }
    if (signature) {
      sessionStorage.setItem(SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY, signature);
    } else {
      sessionStorage.removeItem(SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
}

@Injectable({ providedIn: 'root' })
export class SubscriptionStatusService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  private readonly statusSignal = signal<SubscriptionStatus | null>(null);
  private readonly loadingSignal = signal(false);
  private readonly dismissedSignatureSignal = signal<string | null>(
    readDismissedSignatureFromSession(),
  );

  private loadedTenantId: string | null = null;
  private inFlight = false;

  readonly status = this.statusSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly dismissedSignature = this.dismissedSignatureSignal.asReadonly();

  fetchStatus(): Observable<SubscriptionStatus | null> {
    if (this.inFlight) {
      return of(this.statusSignal());
    }

    this.inFlight = true;
    this.loadingSignal.set(true);

    const context = new HttpContext()
      .set(SKIP_AUTH_REDIRECT, true)
      .set(HANDLE_FORBIDDEN_INLINE, true);

    return this.http.get<unknown>(`${this.apiBaseUrl}/subscriptions/status`, { context }).pipe(
      map((raw) => this.normalizeStatus(raw)),
      tap((parsed) => {
        this.statusSignal.set(parsed);
      }),
      catchError(() => {
        this.statusSignal.set(null);
        return of(null);
      }),
      finalize(() => {
        this.inFlight = false;
        this.loadingSignal.set(false);
      }),
    );
  }

  ensureLoadedForTenant(tenantId: string): void {
    const normalizedTenantId = tenantId.trim();
    if (!normalizedTenantId) {
      return;
    }
    if (
      this.loadedTenantId === normalizedTenantId &&
      (this.statusSignal() !== null || this.loadingSignal() || this.inFlight)
    ) {
      return;
    }

    this.loadedTenantId = normalizedTenantId;
    this.fetchStatus().subscribe();
  }

  isDismissed(tenantId: string | null, status: SubscriptionStatus): boolean {
    const currentDismissed = this.dismissedSignatureSignal();
    if (!currentDismissed) {
      return false;
    }
    return currentDismissed === buildDismissalSignature(tenantId, status);
  }

  dismiss(tenantId: string | null, status: SubscriptionStatus): void {
    const signature = buildDismissalSignature(tenantId, status);
    this.dismissedSignatureSignal.set(signature);
    writeDismissedSignatureToSession(signature);
  }

  reset(clearDismissal = false): void {
    this.statusSignal.set(null);
    this.loadingSignal.set(false);
    this.loadedTenantId = null;
    this.inFlight = false;

    if (clearDismissal) {
      this.dismissedSignatureSignal.set(null);
      writeDismissedSignatureToSession(null);
    }
  }

  private normalizeStatus(raw: unknown): SubscriptionStatus | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return null;
    }

    const record = raw as Record<string, unknown>;
    const payload =
      record['success'] === true &&
      typeof record['data'] === 'object' &&
      record['data'] !== null &&
      !Array.isArray(record['data'])
        ? (record['data'] as Record<string, unknown>)
        : record;

    const rawPlanCode = typeof payload['planCode'] === 'string' ? payload['planCode'] : null;
    const planCode: SubscriptionStatus['planCode'] =
      rawPlanCode && VALID_PLAN_CODES.has(rawPlanCode)
        ? rawPlanCode === 'BASIC'
          ? 'LITE'
          : (rawPlanCode as SubscriptionStatus['planCode'])
        : null;

    const rawStatus = typeof payload['status'] === 'string' ? payload['status'] : 'NONE';
    const status = VALID_SUBSCRIPTION_STATUSES.has(rawStatus)
      ? (rawStatus as SubscriptionStatus['status'])
      : 'NONE';

    const planName =
      typeof payload['planName'] === 'string' && payload['planName'].trim().length > 0
        ? payload['planName'].trim()
        : null;

    const expiresAt =
      typeof payload['expiresAt'] === 'string' && payload['expiresAt'].trim().length > 0
        ? payload['expiresAt'].trim()
        : null;

    const daysRemaining =
      typeof payload['daysRemaining'] === 'number' && Number.isFinite(payload['daysRemaining'])
        ? Math.trunc(payload['daysRemaining'])
        : null;

    return {
      planCode,
      planName,
      status,
      expiresAt,
      daysRemaining,
      isExpiringSoon: payload['isExpiringSoon'] === true,
      isExpired: payload['isExpired'] === true,
    };
  }
}
