import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { resolveProjectPermissions } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import {
  buildDismissalSignature,
  buildSubscriptionExpiryMessage,
  SubscriptionStatus,
} from '../../../models/subscription-status.model';
import {
  SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY,
  SubscriptionStatusService,
} from '../../../services/subscription-status.service';

const HIDDEN_EXACT_PATHS: ReadonlySet<string> = new Set([
  '',
  '/',
  '/planes',
  '/facturacion',
  '/billing',
  '/suscripcion-vencida',
  '/login',
  '/auth/login',
  '/registro',
  '/recuperar-contrasena',
  '/pago/exito',
  '/billing/result',
  '/terminos',
  '/privacidad',
  '/acceso-denegado',
]);

const HIDDEN_PREFIX_PATHS = ['/unirse', '/join', '/invitacion'] as const;

function normalizeRoutePath(rawUrl: string): string {
  const withoutHash = rawUrl.split('#')[0] ?? '';
  const withoutQuery = withoutHash.split('?')[0] ?? '';
  const trimmed = withoutQuery.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  return trimmed.replace(/\/+$/, '') || '/';
}

function isRouteHiddenForGlobalBanner(rawUrl: string): boolean {
  const path = normalizeRoutePath(rawUrl);
  if (HIDDEN_EXACT_PATHS.has(path)) {
    return true;
  }
  return HIDDEN_PREFIX_PATHS.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

function readLocalDismissedSignature(): string | null {
  try {
    if (typeof sessionStorage === 'undefined') {
      return null;
    }
    const value = sessionStorage.getItem(SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY)?.trim();
    return value && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeLocalDismissedSignature(signature: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY, signature);
    }
  } catch {
    // Ignore storage errors in restricted browser contexts.
  }
}

@Component({
  selector: 'app-subscription-expiry-banner',
  imports: [RouterLink],
  templateUrl: './subscription-expiry-banner.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class SubscriptionExpiryBannerComponent {
  private readonly http = inject(HttpClient, { optional: true });
  private readonly authService = this.http ? inject(AuthService, { optional: true }) : null;
  private readonly subscriptionStatusService = this.http
    ? inject(SubscriptionStatusService, { optional: true })
    : null;
  private readonly router = inject(Router, { optional: true });
  private readonly destroyRef = inject(DestroyRef);

  readonly statusOverride = input<SubscriptionStatus | null | undefined>(undefined);
  readonly canManageOverride = input<boolean | undefined>(undefined);
  readonly tenantIdOverride = input<string | null | undefined>(undefined);

  private readonly currentUrl = signal<string>(this.router?.url ?? '');
  private readonly localDismissedSignature = signal<string | null>(readLocalDismissedSignature());
  private hadAuthenticatedUser = false;

  protected readonly effectiveStatus = computed<SubscriptionStatus | null>(() => {
    const override = this.statusOverride();
    if (override !== undefined) {
      return override;
    }
    return this.subscriptionStatusService?.status() ?? null;
  });

  protected readonly canManageBilling = computed<boolean>(() => {
    const override = this.canManageOverride();
    if (override !== undefined) {
      return override;
    }
    const user = this.authService?.currentUser() ?? null;
    return resolveProjectPermissions(user?.role).canManageBilling;
  });

  private readonly effectiveTenantId = computed<string | null>(() => {
    const override = this.tenantIdOverride();
    if (override !== undefined) {
      return override;
    }
    return this.authService?.currentUser()?.tenantId ?? null;
  });

  private readonly isRouteAllowed = computed<boolean>(() => {
    if (this.statusOverride() !== undefined) {
      return true;
    }
    return !isRouteHiddenForGlobalBanner(this.currentUrl());
  });

  protected readonly message = computed<string | null>(() => {
    const status = this.effectiveStatus();
    return status ? buildSubscriptionExpiryMessage(status) : null;
  });

  protected readonly isExpired = computed<boolean>(() => this.effectiveStatus()?.isExpired === true);

  protected readonly variant = computed<'expired' | 'warning'>(() =>
    this.isExpired() ? 'expired' : 'warning',
  );

  protected readonly badgeLabel = computed<string>(() => {
    const status = this.effectiveStatus();
    if (!status) {
      return '';
    }
    if (status.isExpired) {
      return 'SUSCRIPCIÓN VENCIDA';
    }
    if (status.daysRemaining === 0) {
      return 'VENCE HOY';
    }
    return 'POR VENCER';
  });

  protected readonly planName = computed<string | null>(
    () => this.effectiveStatus()?.planName ?? null,
  );

  protected readonly ctaLabel = computed<string>(() => 'Renovar suscripción');

  private readonly isDismissed = computed<boolean>(() => {
    const status = this.effectiveStatus();
    if (!status) {
      return false;
    }
    const tenantId = this.effectiveTenantId();
    if (this.subscriptionStatusService) {
      return this.subscriptionStatusService.isDismissed(tenantId, status);
    }
    return this.localDismissedSignature() === buildDismissalSignature(tenantId, status);
  });

  protected readonly shouldShow = computed<boolean>(() => {
    const status = this.effectiveStatus();
    if (!status || !this.canManageBilling() || !this.isRouteAllowed()) {
      return false;
    }
    if (!status.isExpired && !status.isExpiringSoon) {
      return false;
    }
    return this.message() !== null && !this.isDismissed();
  });

  constructor() {
    if (this.router) {
      this.currentUrl.set(this.router.url);
      this.router.events
        .pipe(
          filter((event): event is NavigationEnd => event instanceof NavigationEnd),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((event) => {
          this.currentUrl.set(event.urlAfterRedirects || event.url);
        });
    }

    if (this.authService && this.subscriptionStatusService) {
      effect(() => {
        if (this.statusOverride() !== undefined) {
          return;
        }
        const user = this.authService!.currentUser();
        const service = this.subscriptionStatusService!;

        if (!user) {
          const shouldClearDismissal = this.hadAuthenticatedUser;
          this.hadAuthenticatedUser = false;
          untracked(() => {
            service.reset(shouldClearDismissal);
          });
          return;
        }

        this.hadAuthenticatedUser = true;
        const canManage = resolveProjectPermissions(user.role).canManageBilling;
        if (!canManage) {
          untracked(() => {
            service.reset(false);
          });
          return;
        }

        untracked(() => {
          service.ensureLoadedForTenant(user.tenantId);
        });
      });
    }
  }

  protected onDismiss(): void {
    const status = this.effectiveStatus();
    if (!status) {
      return;
    }
    const tenantId = this.effectiveTenantId();
    if (this.subscriptionStatusService) {
      this.subscriptionStatusService.dismiss(tenantId, status);
      return;
    }
    const signature = buildDismissalSignature(tenantId, status);
    this.localDismissedSignature.set(signature);
    writeLocalDismissedSignature(signature);
  }
}
