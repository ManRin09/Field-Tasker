import { HttpClient, HttpParams } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, of, tap, type Observable } from 'rxjs';
import { API_BASE_URL } from '../core/config/api.config';
import {
  buildPlanUpgradeNotice,
  formatPlanDisplayName,
  isUnlimited,
  NumericLimitKey,
  PlanFeatureKey,
  PlanUpgradeNotice,
  TenantEntitlements,
} from '../models/entitlements.model';

@Injectable({ providedIn: 'root' })
export class EntitlementsService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  private readonly entitlementsSignal = signal<TenantEntitlements | null>(null);
  private readonly loadingSignal = signal(false);
  private readonly upgradeNoticeSignal = signal<PlanUpgradeNotice | null>(null);
  private activeProjectId: string | null = null;

  readonly entitlements = this.entitlementsSignal.asReadonly();
  readonly loading = this.loadingSignal.asReadonly();
  readonly upgradeNotice = this.upgradeNoticeSignal.asReadonly();

  readonly planLabel = computed(() => {
    const current = this.entitlementsSignal();
    return current ? formatPlanDisplayName(current.planName || current.plan) : null;
  });

  fetchEntitlements(projectId?: string): Observable<TenantEntitlements> {
    const normalizedProjectId = projectId?.trim() || null;
    this.activeProjectId = normalizedProjectId;
    this.loadingSignal.set(true);

    const options = normalizedProjectId
      ? { params: new HttpParams().set('projectId', normalizedProjectId) }
      : {};

    return this.http.get<TenantEntitlements>(`${this.apiBaseUrl}/billing/entitlements`, options).pipe(
      tap({
        next: (data) => {
          this.entitlementsSignal.set(data);
          this.loadingSignal.set(false);
        },
        error: () => {
          this.loadingSignal.set(false);
        },
      }),
    );
  }

  refresh(projectId?: string): void {
    const targetProjectId =
      projectId !== undefined ? projectId : (this.activeProjectId ?? undefined);
    this.fetchEntitlements(targetProjectId)
      .pipe(catchError(() => of(null)))
      .subscribe();
  }

  hasFeature(feature: PlanFeatureKey): boolean {
    const current = this.entitlementsSignal();
    if (!current) {
      return true;
    }
    return Boolean(current.features[feature]);
  }

  isLimitReached(limitKey: NumericLimitKey): boolean {
    const current = this.entitlementsSignal();
    if (!current) {
      return false;
    }

    const max = current.limits[limitKey];
    if (isUnlimited(max)) {
      return false;
    }

    switch (limitKey) {
      case 'maxProjects':
        return current.usage.projects >= max!;
      case 'maxSupervisors':
        return current.usage.supervisors >= max!;
      case 'maxTechnicians':
        return current.usage.technicians >= max!;
      case 'maxEvidencesPerMonth':
        return current.usage.evidencesThisMonth >= max!;
    }
  }

  handleEntitlementError(error: unknown): PlanUpgradeNotice | null {
    const notice = buildPlanUpgradeNotice(error);
    if (notice) {
      this.upgradeNoticeSignal.set(notice);
    }
    return notice;
  }

  dismissUpgradeNotice(): void {
    this.upgradeNoticeSignal.set(null);
  }

  reset(): void {
    this.entitlementsSignal.set(null);
    this.loadingSignal.set(false);
    this.upgradeNoticeSignal.set(null);
    this.activeProjectId = null;
  }
}
