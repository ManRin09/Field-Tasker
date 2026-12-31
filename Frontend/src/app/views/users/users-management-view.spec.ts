import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { API_BASE_URL } from '../../core/config/api.config';
import { apiResponseInterceptor } from '../../core/interceptors/api-response.interceptor';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../core/interceptors/error.interceptor';
import { AuthService } from '../../core/services/auth.service';
import type { SubscriptionOverview } from '../../models/billing-subscription.model';
import type { TenantUser } from '../../models/tenant-user.model';
import { UsersManagementViewComponent } from './users-management-view.component';

function buildUsersFixture(): TenantUser[] {
  return [
    {
      id: 'u-admin',
      tenantId: 't-1',
      fullName: 'Admin Principal',
      email: 'admin@redesnorte.co',
      phone: '+573000000001',
      role: 'ADMIN',
      isActive: true,
      assignedProjects: [],
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    {
      id: 'u-sup-1',
      tenantId: 't-1',
      fullName: 'Marta Ríos',
      email: 'marta@redesnorte.co',
      phone: '+573001112200',
      role: 'SUPERVISOR',
      isActive: true,
      assignedProjects: [{ id: 'prj-1', code: 'PRJ-01', name: 'Torre Norte' }],
      createdAt: '2026-12-02T10:00:00.000Z',
      updatedAt: '2026-12-02T10:00:00.000Z',
    },
    {
      id: 'u-tech-1',
      tenantId: 't-1',
      fullName: 'Carlos Pérez',
      email: 'carlos@redesnorte.co',
      phone: '+573009998877',
      role: 'TECH',
      isActive: true,
      assignedProjects: [{ id: 'prj-1', code: 'PRJ-01', name: 'Torre Norte' }],
      createdAt: '2026-12-03T10:00:00.000Z',
      updatedAt: '2026-12-03T10:00:00.000Z',
    },
    {
      id: 'u-tech-2',
      tenantId: 't-1',
      fullName: 'Luis Gómez',
      email: 'luis@redesnorte.co',
      phone: '+573005554433',
      role: 'TECH',
      isActive: false,
      assignedProjects: [],
      createdAt: '2026-12-04T10:00:00.000Z',
      updatedAt: '2026-12-04T10:00:00.000Z',
    },
  ];
}

function buildProfileEnvelope(subscriptionStatus: 'ACTIVE' | 'EXPIRED' = 'ACTIVE') {
  return {
    success: true,
    data: {
      userId: 'u-admin',
      tenantId: 't-1',
      fullName: 'Admin Principal',
      email: 'admin@redesnorte.co',
      phone: '+573000000001',
      role: 'ADMIN',
      isActive: true,
      tenant: {
        id: 't-1',
        name: 'Redes Norte S.A.S.',
        planCode: 'PRO',
        subscriptionStatus,
      },
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
    timestamp: '2026-12-30T20:00:00.000Z',
  };
}

function buildOverview(overrides?: {
  isExpired?: boolean;
  status?: 'ACTIVE' | 'EXPIRED';
  downgradeExcess?: number;
}): SubscriptionOverview {
  const isExpired = overrides?.isExpired ?? false;
  const excess = overrides?.downgradeExcess ?? 0;

  return {
    subscription: {
      planCode: 'PRO',
      planName: 'Pro',
      status: overrides?.status ?? (isExpired ? 'EXPIRED' : 'ACTIVE'),
      expiresAt: isExpired ? '2026-12-20T00:00:00.000Z' : '2027-01-25T00:00:00.000Z',
      daysRemaining: isExpired ? -10 : 26,
      isExpiringSoon: false,
      isExpired,
    },
    usage: {
      projects: 2,
      activeTechnicians: excess > 0 ? 5 + excess : 1,
      activeSupervisors: 1,
      evidencesThisMonth: 12,
      storageUsedBytes: 2 * 1024 * 1024 * 1024,
      storageLimitBytes: 50 * 1024 * 1024 * 1024,
    },
    plans: [
      {
        planCode: 'LITE',
        code: 'LITE',
        name: 'Lite',
        tierOrder: 1,
        monthlyPriceUsd: 20,
        amountInCents: 8_000_000,
        currency: 'COP',
        storageBaseGb: 10,
        storageLimitBytes: 10 * 1024 * 1024 * 1024,
        maxTechnicians: 5,
        limits: {
          maxProjects: 5,
          maxSupervisors: 1,
          maxTechnicians: 5,
          maxEvidencesPerMonth: 200,
        },
        benefits: [],
        gainedBenefits: [],
        keptBenefits: [],
        lostBenefits: [],
        isCurrentPlan: false,
        isDowngrade: true,
        eligible: excess === 0,
        reasons:
          excess > 0
            ? [
                {
                  type: 'TECHNICIANS',
                  current: 5 + excess,
                  limit: 5,
                  excess,
                  message: `Tienes ${5 + excess} técnicos activos y el plan Lite solo permite 5.`,
                },
              ]
            : [],
      },
      {
        planCode: 'PRO',
        code: 'PRO',
        name: 'Pro',
        tierOrder: 2,
        monthlyPriceUsd: 60,
        amountInCents: 24_000_000,
        currency: 'COP',
        storageBaseGb: 50,
        storageLimitBytes: 50 * 1024 * 1024 * 1024,
        maxTechnicians: 20,
        limits: {
          maxProjects: 25,
          maxSupervisors: 5,
          maxTechnicians: 20,
          maxEvidencesPerMonth: 2000,
        },
        benefits: [],
        gainedBenefits: [],
        keptBenefits: [],
        lostBenefits: [],
        isCurrentPlan: true,
        isDowngrade: false,
        eligible: true,
        reasons: [],
      },
    ],
  };
}

describe('UsersManagementViewComponent', () => {
  let httpMock: HttpTestingController;
  let apiBaseUrl: string;
  let authService: AuthService;
  let router: Router;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [UsersManagementViewComponent],
      providers: [
        provideRouter(routes),
        provideHttpClient(
          withInterceptors([authInterceptor, apiResponseInterceptor, errorInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    authService.setSession(
      {
        userId: 'u-admin',
        tenantId: 't-1',
        role: 'ADMIN',
        email: 'admin@redesnorte.co',
      },
      'jwt-admin',
    );
  });

  afterEach(() => {
    httpMock.verify();
    authService.clearSession();
  });

  function flushInitialLoad(
    users: TenantUser[] = buildUsersFixture(),
    overview: SubscriptionOverview = buildOverview(),
    profileStatus: 'ACTIVE' | 'EXPIRED' = 'ACTIVE',
  ): void {
    httpMock.expectOne(`${apiBaseUrl}/users?page=1&limit=100`).flush({
      success: true,
      data: {
        items: users,
        total: users.length,
        page: 1,
        limit: 100,
        totalPages: users.length > 0 ? 1 : 0,
      },
      timestamp: '2026-12-30T20:00:00.000Z',
    });
    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileEnvelope(profileStatus));
    httpMock.expectOne(`${apiBaseUrl}/billing/subscription/overview`).flush({
      success: true,
      data: overview,
      timestamp: '2026-12-30T20:00:00.000Z',
    });
  }

  it('loads users, KPIs, downgrade hint, filters by tab/search, and links to Cuadrillas y QR', () => {
    const fixture = TestBed.createComponent(UsersManagementViewComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="users-loading"]')).not.toBeNull();

    flushInitialLoad(buildUsersFixture(), buildOverview({ downgradeExcess: 3 }));
    fixture.detectChanges();

    expect(el.textContent).toContain('Gestión de supervisores y técnicos');
    expect(el.textContent).toContain('Redes Norte S.A.S.');
    expect(el.querySelector('[data-testid="users-plan-badge"]')?.textContent?.trim()).toBe('PRO');

    // ADMIN account excluded from crew list (3 visible: 1 sup + 2 techs)
    expect(el.querySelectorAll('[data-testid="user-row"]').length).toBe(3);
    expect(el.querySelector('[data-testid="kpi-active-supervisors"]')?.textContent).toContain('1');
    expect(el.querySelector('[data-testid="kpi-active-supervisors"]')?.textContent).toContain('/ 5');
    expect(el.querySelector('[data-testid="kpi-active-technicians"]')?.textContent).toContain('/ 20');
    expect(el.querySelector('[data-testid="downgrade-tech-hint"]')?.textContent).toContain(
      'Para bajar a Lite debes desactivar 3 técnicos.',
    );
    expect(el.querySelector('[data-testid="kpi-inactive-users"]')?.textContent).toContain('1');

    // Direct project link to Cuadrillas y QR
    const crewLink = el.querySelector('a[href="/projects/prj-1/cuadrillas"]');
    expect(crewLink).not.toBeNull();

    // Filter tabs
    (el.querySelector('[data-testid="filter-tab-SUPERVISOR"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="user-row"]').length).toBe(1);
    expect(el.querySelector('[data-testid="user-row"]')?.textContent).toContain('Marta Ríos');

    (el.querySelector('[data-testid="filter-tab-INACTIVE"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="user-row"]').length).toBe(1);
    expect(el.querySelector('[data-testid="user-row"]')?.textContent).toContain('Luis Gómez');

    // Search by phone across all users
    (el.querySelector('[data-testid="filter-tab-ALL"]') as HTMLButtonElement).click();
    const searchInput = el.querySelector('[data-testid="users-search-input"]') as HTMLInputElement;
    searchInput.value = '9998877';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="user-row"]').length).toBe(1);
    expect(el.querySelector('[data-testid="user-row"]')?.textContent).toContain('Carlos Pérez');
  });

  it('handles role change, deactivation confirmation modal, reactivation, and user creation', () => {
    const fixture = TestBed.createComponent(UsersManagementViewComponent);
    fixture.detectChanges();
    flushInitialLoad();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;

    // 1. Change role TECH -> SUPERVISOR for Carlos Pérez
    const techRow = el.querySelector('[data-user-id="u-tech-1"]') as HTMLElement;
    const roleSelect = techRow.querySelector('[data-testid="select-user-role"]') as HTMLSelectElement;
    roleSelect.value = 'SUPERVISOR';
    roleSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const patchRoleReq = httpMock.expectOne(`${apiBaseUrl}/users/u-tech-1`);
    expect(patchRoleReq.request.method).toBe('PATCH');
    expect(patchRoleReq.request.body).toEqual({ role: 'SUPERVISOR' });
    patchRoleReq.flush({
      success: true,
      data: { ...buildUsersFixture()[2], role: 'SUPERVISOR' },
      timestamp: '2026-12-30T20:01:00.000Z',
    });
    httpMock.expectOne(`${apiBaseUrl}/billing/subscription/overview`).flush({
      success: true,
      data: buildOverview(),
      timestamp: '2026-12-30T20:01:00.000Z',
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="users-feedback"]')?.textContent).toContain('Supervisor');

    // 2. Deactivate active user via confirmation modal
    (techRow.querySelector('[data-testid="btn-deactivate-user"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="confirm-deactivate-modal"]')).not.toBeNull();
    (el.querySelector('[data-testid="btn-confirm-deactivate"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const delReq = httpMock.expectOne(`${apiBaseUrl}/users/u-tech-1`);
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush({
      success: true,
      data: { ...buildUsersFixture()[2], role: 'SUPERVISOR', isActive: false },
      timestamp: '2026-12-30T20:02:00.000Z',
    });
    httpMock.expectOne(`${apiBaseUrl}/billing/subscription/overview`).flush({
      success: true,
      data: buildOverview(),
      timestamp: '2026-12-30T20:02:00.000Z',
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="users-feedback"]')?.textContent).toContain(
      'cupo ya quedó disponible',
    );

    // 3. Reactivate inactive user (Luis Gómez)
    const inactiveRow = el.querySelector('[data-user-id="u-tech-2"]') as HTMLElement;
    (inactiveRow.querySelector('[data-testid="btn-activate-user"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const reactivateReq = httpMock.expectOne(`${apiBaseUrl}/users/u-tech-2`);
    expect(reactivateReq.request.method).toBe('PATCH');
    expect(reactivateReq.request.body).toEqual({ isActive: true });
    reactivateReq.flush({
      success: true,
      data: { ...buildUsersFixture()[3], isActive: true },
      timestamp: '2026-12-30T20:03:00.000Z',
    });
    httpMock.expectOne(`${apiBaseUrl}/billing/subscription/overview`).flush({
      success: true,
      data: buildOverview(),
      timestamp: '2026-12-30T20:03:00.000Z',
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="users-feedback"]')?.textContent).toContain('reactivado');

    // 4. Register new technician
    (el.querySelector('[data-testid="btn-open-create-user"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const setInput = (selector: string, value: string): void => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    setInput('#usr_full_name', 'Laura Martínez');
    setInput('#usr_email', 'laura@redesnorte.co');
    setInput('#usr_phone', '+573001234567');
    setInput('#usr_password', 'TempPass2026!');
    fixture.detectChanges();

    (el.querySelector('[data-testid="create-user-modal"] form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();

    const createReq = httpMock.expectOne(`${apiBaseUrl}/users`);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      fullName: 'Laura Martínez',
      email: 'laura@redesnorte.co',
      phone: '+573001234567',
      role: 'TECH',
      password: 'TempPass2026!',
      isActive: true,
    });
    createReq.flush({
      success: true,
      data: {
        id: 'u-tech-3',
        tenantId: 't-1',
        fullName: 'Laura Martínez',
        email: 'laura@redesnorte.co',
        phone: '+573001234567',
        role: 'TECH',
        isActive: true,
        assignedProjects: [],
        createdAt: '2026-12-30T20:04:00.000Z',
        updatedAt: '2026-12-30T20:04:00.000Z',
      },
      timestamp: '2026-12-30T20:04:00.000Z',
    });
    httpMock.expectOne(`${apiBaseUrl}/billing/subscription/overview`).flush({
      success: true,
      data: buildOverview(),
      timestamp: '2026-12-30T20:04:00.000Z',
    });
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="user-row"]').length).toBe(4);
  });

  it('shows useful empty state with register/projects CTAs (no Volver al inicio) when tenant has 0 crew', () => {
    const fixture = TestBed.createComponent(UsersManagementViewComponent);
    fixture.detectChanges();
    flushInitialLoad([buildUsersFixture()[0]]); // Only ADMIN exists
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const emptyState = el.querySelector('[data-testid="users-empty-state"]');
    expect(emptyState?.textContent).toContain('Aún no tienes supervisores ni técnicos registrados');
    expect(emptyState?.textContent).not.toContain('Volver al inicio');
    expect(emptyState?.querySelector('a[href="/projects"]')).not.toBeNull();
  });

  it('allows deactivating technicians during expired subscription mode while blocking create/role/reactivate', () => {
    const fixture = TestBed.createComponent(UsersManagementViewComponent);
    fixture.detectChanges();
    flushInitialLoad(buildUsersFixture(), buildOverview({ isExpired: true, downgradeExcess: 2 }), 'EXPIRED');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="users-expired-banner"]')).not.toBeNull();
    expect(
      (el.querySelector('[data-testid="btn-open-create-user"]') as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(el.querySelector('[data-testid="btn-back-projects"]')).toBeNull();

    const techRow = el.querySelector('[data-user-id="u-tech-1"]') as HTMLElement;
    expect(
      (techRow.querySelector('[data-testid="select-user-role"]') as HTMLSelectElement).disabled,
    ).toBe(true);
    const deactivateBtn = techRow.querySelector(
      '[data-testid="btn-deactivate-user"]',
    ) as HTMLButtonElement;
    expect(deactivateBtn.disabled).toBe(false);

    deactivateBtn.click();
    fixture.detectChanges();
    (el.querySelector('[data-testid="btn-confirm-deactivate"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const delReq = httpMock.expectOne(`${apiBaseUrl}/users/u-tech-1`);
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush({
      success: true,
      data: { ...buildUsersFixture()[2], isActive: false },
      timestamp: '2026-12-30T20:05:00.000Z',
    });
    httpMock.expectOne(`${apiBaseUrl}/billing/subscription/overview`).flush({
      success: true,
      data: buildOverview({ isExpired: true }),
      timestamp: '2026-12-30T20:05:00.000Z',
    });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="users-feedback"]')?.textContent).toContain('desactivó');
  });

  it('redirects TECH role away from /usuarios via roleGuard', async () => {
    authService.setSession(
      {
        userId: 'u-tech-1',
        tenantId: 't-1',
        role: 'TECH',
        email: 'tech@redesnorte.co',
      },
      'jwt-tech',
    );
    await RouterTestingHarness.create('/usuarios');
    expect(router.url).toBe('/acceso-denegado');
  });
});
