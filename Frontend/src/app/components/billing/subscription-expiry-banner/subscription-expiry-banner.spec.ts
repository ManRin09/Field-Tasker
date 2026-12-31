import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from '../../../app';
import { routes } from '../../../app.routes';
import { API_BASE_URL } from '../../../core/config/api.config';
import { apiResponseInterceptor } from '../../../core/interceptors/api-response.interceptor';
import { authInterceptor } from '../../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../../core/interceptors/error.interceptor';
import { AuthService } from '../../../core/services/auth.service';
import {
  formatSubscriptionExpiryDate,
  SubscriptionStatus,
} from '../../../models/subscription-status.model';
import {
  SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY,
  SubscriptionStatusService,
} from '../../../services/subscription-status.service';
import { SubscriptionExpiryBannerComponent } from './subscription-expiry-banner.component';

function buildStatus(overrides: Partial<SubscriptionStatus> = {}): SubscriptionStatus {
  return {
    planCode: 'PRO',
    planName: 'Pro',
    status: 'ACTIVE',
    expiresAt: '2027-01-02T17:00:00.000Z',
    daysRemaining: 3,
    isExpiringSoon: true,
    isExpired: false,
    ...overrides,
  };
}

describe('SubscriptionExpiryBannerComponent (standalone rendering & sessionStorage)', () => {
  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [SubscriptionExpiryBannerComponent],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('renders amber warning with dynamic messages for 3, 2, 1, and 0 days remaining', () => {
    const fixture = TestBed.createComponent(SubscriptionExpiryBannerComponent);
    const formattedDate = formatSubscriptionExpiryDate('2027-01-02T17:00:00.000Z');

    fixture.componentRef.setInput('canManageOverride', true);
    fixture.componentRef.setInput('tenantIdOverride', 'tenant-1');
    fixture.componentRef.setInput('statusOverride', buildStatus({ daysRemaining: 3 }));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const banner = el.querySelector('[data-testid="subscription-expiry-banner"]') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.innerHTML).toContain('bg-amber-950/60');
    expect(el.querySelector('[data-testid="subscription-expiry-badge"]')?.textContent?.trim()).toBe(
      'POR VENCER',
    );
    expect(
      el.querySelector('[data-testid="subscription-expiry-message"]')?.textContent?.trim(),
    ).toBe(`Tu suscripción vence en 3 días (el ${formattedDate}). Renuévala para evitar interrupciones.`);
    expect(
      el.querySelector('[data-testid="btn-renew-subscription"]')?.getAttribute('href'),
    ).toBe('/facturacion');

    fixture.componentRef.setInput('statusOverride', buildStatus({ daysRemaining: 2 }));
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="subscription-expiry-message"]')?.textContent?.trim(),
    ).toBe(`Tu suscripción vence en 2 días (el ${formattedDate}).`);

    fixture.componentRef.setInput('statusOverride', buildStatus({ daysRemaining: 1 }));
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="subscription-expiry-message"]')?.textContent?.trim(),
    ).toBe(`Tu suscripción vence mañana (${formattedDate}).`);

    fixture.componentRef.setInput('statusOverride', buildStatus({ daysRemaining: 0 }));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="subscription-expiry-badge"]')?.textContent?.trim()).toBe(
      'VENCE HOY',
    );
    expect(
      el.querySelector('[data-testid="subscription-expiry-message"]')?.textContent?.trim(),
    ).toBe('Tu suscripción vence hoy.');
  });

  it('renders red expired banner when isExpired is true', () => {
    const fixture = TestBed.createComponent(SubscriptionExpiryBannerComponent);
    const expiresAt = '2026-12-28T17:00:00.000Z';
    const formattedDate = formatSubscriptionExpiryDate(expiresAt);

    fixture.componentRef.setInput('canManageOverride', true);
    fixture.componentRef.setInput('tenantIdOverride', 'tenant-1');
    fixture.componentRef.setInput(
      'statusOverride',
      buildStatus({
        status: 'EXPIRED',
        expiresAt,
        daysRemaining: -2,
        isExpiringSoon: false,
        isExpired: true,
      }),
    );
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const banner = el.querySelector('[data-testid="subscription-expiry-banner"]') as HTMLElement;
    expect(banner).not.toBeNull();
    expect(banner.innerHTML).toContain('bg-red-950/70');
    expect(el.querySelector('[data-testid="subscription-expiry-badge"]')?.textContent?.trim()).toBe(
      'SUSCRIPCIÓN VENCIDA',
    );
    expect(
      el.querySelector('[data-testid="subscription-expiry-message"]')?.textContent?.trim(),
    ).toBe(`Tu suscripción del plan Pro expiró el ${formattedDate}. Renuévala para evitar interrupciones.`);
  });

  it('hides banner when more than 3 days remain or when plan has no expiration date', () => {
    const fixture = TestBed.createComponent(SubscriptionExpiryBannerComponent);
    fixture.componentRef.setInput('canManageOverride', true);
    fixture.componentRef.setInput(
      'statusOverride',
      buildStatus({ daysRemaining: 10, isExpiringSoon: false, isExpired: false }),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="subscription-expiry-banner"]')).toBeNull();

    fixture.componentRef.setInput(
      'statusOverride',
      buildStatus({
        planCode: null,
        planName: null,
        status: 'NONE',
        expiresAt: null,
        daysRemaining: null,
        isExpiringSoon: false,
        isExpired: false,
      }),
    );
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="subscription-expiry-banner"]')).toBeNull();
  });

  it('dismisses banner for current session via sessionStorage and reappears when state escalates', () => {
    const firstFixture = TestBed.createComponent(SubscriptionExpiryBannerComponent);
    firstFixture.componentRef.setInput('canManageOverride', true);
    firstFixture.componentRef.setInput('tenantIdOverride', 'tenant-1');
    firstFixture.componentRef.setInput('statusOverride', buildStatus({ daysRemaining: 3 }));
    firstFixture.detectChanges();

    (
      firstFixture.nativeElement.querySelector(
        '[data-testid="btn-dismiss-expiry-banner"]',
      ) as HTMLButtonElement
    ).click();
    firstFixture.detectChanges();

    expect(
      firstFixture.nativeElement.querySelector('[data-testid="subscription-expiry-banner"]'),
    ).toBeNull();
    expect(sessionStorage.getItem(SUBSCRIPTION_EXPIRY_DISMISSED_STORAGE_KEY)).toBe(
      'tenant-1:day-3:2027-01-02T17:00:00.000Z',
    );
    firstFixture.destroy();

    const secondFixture = TestBed.createComponent(SubscriptionExpiryBannerComponent);
    secondFixture.componentRef.setInput('canManageOverride', true);
    secondFixture.componentRef.setInput('tenantIdOverride', 'tenant-1');
    secondFixture.componentRef.setInput('statusOverride', buildStatus({ daysRemaining: 3 }));
    secondFixture.detectChanges();
    expect(
      secondFixture.nativeElement.querySelector('[data-testid="subscription-expiry-banner"]'),
    ).toBeNull();

    secondFixture.componentRef.setInput(
      'statusOverride',
      buildStatus({
        status: 'EXPIRED',
        daysRemaining: -1,
        isExpiringSoon: false,
        isExpired: true,
      }),
    );
    secondFixture.detectChanges();
    expect(
      secondFixture.nativeElement.querySelector('[data-testid="subscription-expiry-banner"]'),
    ).not.toBeNull();
  });
});

describe('SubscriptionExpiryBannerComponent (App layout, roles & JWT HTTP integration)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let subscriptionStatusService: SubscriptionStatusService;
  let router: Router;
  let apiBaseUrl: string;

  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(
          withInterceptors([authInterceptor, apiResponseInterceptor, errorInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    subscriptionStatusService = TestBed.inject(SubscriptionStatusService);
    router = TestBed.inject(Router);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => {
    httpMock.verify();
    subscriptionStatusService.reset(true);
    authService.clearSession();
    sessionStorage.clear();
  });

  it('calls GET /subscriptions/status with Bearer JWT for ADMIN on /projects and hides on /planes', async () => {
    authService.setSession(
      {
        userId: 'user-admin',
        tenantId: 'tenant-1',
        role: 'ADMIN',
        email: 'admin@empresa.co',
        fullName: 'Admin Demo',
      },
      'jwt-admin-123',
    );

    const fixture = TestBed.createComponent(App);
    await router.navigateByUrl('/projects');
    fixture.detectChanges();

    const statusReq = httpMock.expectOne(`${apiBaseUrl}/subscriptions/status`);
    expect(statusReq.request.method).toBe('GET');
    expect(statusReq.request.withCredentials).toBe(true);
    expect(statusReq.request.headers.get('Authorization')).toBe('Bearer jwt-admin-123');
    statusReq.flush({
      success: true,
      data: buildStatus({ daysRemaining: 2 }),
      timestamp: '2026-12-30T20:00:00.000Z',
    });

    // Flush the parallel requests triggered by ProjectsListViewComponent on /projects
    httpMock.match(`${apiBaseUrl}/auth/me`).forEach((req) =>
      req.flush({
        success: true,
        data: {
          userId: 'user-admin',
          tenantId: 'tenant-1',
          fullName: 'Admin Demo',
          email: 'admin@empresa.co',
          phone: '+573001112233',
          role: 'ADMIN',
          isActive: true,
          tenant: {
            id: 'tenant-1',
            name: 'Empresa Demo',
            planCode: 'PRO',
            subscriptionStatus: 'ACTIVE',
          },
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-30T00:00:00.000Z',
        },
        timestamp: '2026-12-30T20:00:00.000Z',
      }),
    );
    httpMock.match(`${apiBaseUrl}/projects`).forEach((req) =>
      req.flush({ success: true, data: [], timestamp: '2026-12-30T20:00:00.000Z' }),
    );
    httpMock.match(`${apiBaseUrl}/billing/entitlements`).forEach((req) =>
      req.flush({
        success: true,
        data: {
          plan: 'PRO',
          planName: 'PRO',
          status: 'ACTIVE',
          limits: {
            maxProjects: 25,
            maxSupervisors: 5,
            maxTechnicians: 20,
            maxEvidencesPerMonth: 2000,
          },
          usage: { projects: 0, supervisors: 0, technicians: 0, evidencesThisMonth: 0 },
          features: {
            canExportPdf: true,
            canUseQrCheckIn: true,
            canConnectGoogleDrive: true,
            customBranding: false,
          },
        },
        timestamp: '2026-12-30T20:00:00.000Z',
      }),
    );

    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="subscription-expiry-banner"]'),
    ).not.toBeNull();

    await router.navigateByUrl('/planes');
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="subscription-expiry-banner"]'),
    ).toBeNull();
  });

  it('does NOT call GET /subscriptions/status or show banner for SUPERVISOR or TECH', async () => {
    for (const role of ['SUPERVISOR', 'TECH'] as const) {
      authService.setSession(
        {
          userId: `user-${role.toLowerCase()}`,
          tenantId: 'tenant-1',
          role,
          email: `${role.toLowerCase()}@empresa.co`,
          fullName: `Usuario ${role}`,
        },
        `jwt-${role.toLowerCase()}`,
      );

      await router.navigateByUrl('/campo');
      const fixture = TestBed.createComponent(App);
      fixture.detectChanges();

      httpMock.expectNone(`${apiBaseUrl}/subscriptions/status`);
      expect(
        fixture.nativeElement.querySelector('[data-testid="subscription-expiry-banner"]'),
      ).toBeNull();

      fixture.destroy();
    }
  });
});
