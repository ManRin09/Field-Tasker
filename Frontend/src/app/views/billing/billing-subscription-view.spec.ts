import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { routes } from '../../app.routes';
import { API_BASE_URL } from '../../core/config/api.config';
import { apiResponseInterceptor } from '../../core/interceptors/api-response.interceptor';
import { authInterceptor } from '../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../core/interceptors/error.interceptor';
import { AuthService } from '../../core/services/auth.service';
import type { SubscriptionOverview } from '../../models/billing-subscription.model';
import { BillingService } from '../../services/billing.service';
import { SubscriptionBlockedViewComponent } from '../shared/subscription-blocked/subscription-blocked-view.component';
import { BillingSubscriptionViewComponent } from './billing-subscription-view.component';

function buildOverview(overrides?: Partial<SubscriptionOverview>): SubscriptionOverview {
  const sharedBenefit = {
    key: 'webp_compression',
    label: 'Compresión y conversión de imágenes a .webp al subir',
    included: true,
    category: 'STORAGE' as const,
  };
  const proFolderBenefit = {
    key: 'hierarchical_actas_folders',
    label: 'Carpetas jerárquicas completas en Actas y Firmas',
    included: true,
    category: 'DOCUMENTS' as const,
    highlight: true,
  };
  const plusSupportBenefit = {
    key: 'priority_support',
    label: 'Soporte prioritario',
    included: true,
    category: 'SUPPORT' as const,
    highlight: true,
  };

  return {
    subscription: {
      planCode: 'PRO',
      planName: 'Pro',
      status: 'EXPIRED',
      expiresAt: '2026-12-20T00:00:00.000Z',
      daysRemaining: -10,
      isExpiringSoon: false,
      isExpired: true,
    },
    usage: {
      projects: 20,
      activeTechnicians: 8,
      activeSupervisors: 4,
      evidencesThisMonth: 2000,
      storageUsedBytes: 12 * 1024 * 1024 * 1024,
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
        benefits: [
          sharedBenefit,
          { ...proFolderBenefit, included: false },
          { ...plusSupportBenefit, included: false },
        ],
        gainedBenefits: [],
        keptBenefits: [sharedBenefit],
        lostBenefits: [proFolderBenefit],
        isCurrentPlan: false,
        isDowngrade: true,
        eligible: false,
        reasons: [
          {
            type: 'TECHNICIANS',
            current: 8,
            limit: 5,
            excess: 3,
            message:
              'Tienes 8 técnicos activos y el plan seleccionado solo permite 5. Desactiva o elimina 3 técnicos para poder cambiar de plan.',
          },
          {
            type: 'STORAGE',
            currentBytes: 12 * 1024 * 1024 * 1024,
            limitBytes: 10 * 1024 * 1024 * 1024,
            excessBytes: 2 * 1024 * 1024 * 1024,
            message:
              'Estás usando 12 GB de almacenamiento y el plan seleccionado solo permite 10 GB. Libera 2 GB en Actas y Firmas/evidencias antes de bajar de plan.',
          },
        ],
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
        benefits: [sharedBenefit, proFolderBenefit, { ...plusSupportBenefit, included: false }],
        gainedBenefits: [],
        keptBenefits: [sharedBenefit, proFolderBenefit],
        lostBenefits: [],
        isCurrentPlan: true,
        isDowngrade: false,
        eligible: true,
        reasons: [],
      },
      {
        planCode: 'PRO_PLUS',
        code: 'PRO_PLUS',
        name: 'Pro Plus',
        tierOrder: 3,
        monthlyPriceUsd: 120,
        amountInCents: 48_000_000,
        currency: 'COP',
        storageBaseGb: 150,
        storageLimitBytes: 150 * 1024 * 1024 * 1024,
        maxTechnicians: null,
        limits: {
          maxProjects: null,
          maxSupervisors: null,
          maxTechnicians: null,
          maxEvidencesPerMonth: null,
        },
        benefits: [sharedBenefit, proFolderBenefit, plusSupportBenefit],
        gainedBenefits: [plusSupportBenefit],
        keptBenefits: [sharedBenefit, proFolderBenefit],
        lostBenefits: [],
        isCurrentPlan: false,
        isDowngrade: false,
        eligible: true,
        reasons: [],
      },
    ],
    ...overrides,
  };
}

describe('BillingSubscriptionViewComponent', () => {
  let httpMock: HttpTestingController;
  let apiBaseUrl: string;
  let billingService: BillingService;
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BillingSubscriptionViewComponent],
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
    billingService = TestBed.inject(BillingService);
    authService = TestBed.inject(AuthService);
    authService.setSession(
      {
        userId: 'u-admin',
        tenantId: 't-1',
        role: 'ADMIN',
        email: 'admin@empresa.co',
      },
      'jwt-admin',
    );
  });

  afterEach(() => {
    httpMock.verify();
    authService.clearSession();
  });

  it('renders LITE/PRO/PRO_PLUS benefits, comparison panel (Ganas/Conservas/Pierdes), blocks ineligible downgrade, and redirects eligible plan', () => {
    const redirectSpy = vi
      .spyOn(billingService, 'redirectToWompiCheckout')
      .mockImplementation(() => undefined);

    const fixture = TestBed.createComponent(BillingSubscriptionViewComponent);
    fixture.detectChanges();

    httpMock
      .expectOne(`${apiBaseUrl}/billing/subscription/overview`)
      .flush({ success: true, data: buildOverview(), timestamp: '2026-12-30T19:00:00.000Z' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="billing-hero-panel"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="billing-plan-code"]')?.textContent?.trim()).toBe('PRO');
    expect(el.querySelector('[data-testid="billing-status-badge"]')?.textContent?.trim()).toBe(
      'VENCIDA',
    );
    expect(el.querySelector('[data-testid="btn-hero-change-plan"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="btn-hero-manage-crew"]')?.getAttribute('href')).toBe(
      '/usuarios',
    );
    expect(el.querySelector('[data-testid="btn-hero-view-storage"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="billing-expired-banner"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="billing-active-techs"]')?.textContent?.trim()).toBe('8');
    expect(el.querySelector('[data-testid="billing-storage-text"]')?.textContent).toContain('12 GB');
    expect(el.querySelector('[data-testid="billing-quota-projects"]')?.getAttribute('data-alert-level')).toBe('warning');
    expect(el.querySelector('[data-testid="billing-quota-supervisors"]')?.textContent).toContain('4');
    expect(el.querySelector('[data-testid="billing-quota-evidences"]')?.getAttribute('data-alert-level')).toBe('full');

    // Benefits markers on LITE card (included + excluded)
    const liteBenefits = el.querySelectorAll('[data-testid="plan-benefits-LITE"] li');
    expect(liteBenefits.length).toBe(3);
    expect(liteBenefits[0].getAttribute('data-included')).toBe('true');
    expect(liteBenefits[1].getAttribute('data-included')).toBe('false');

    // Default compared plan is first non-current plan: LITE (shows lost benefit + kept benefit)
    expect(el.querySelector('[data-testid="comparison-lost"]')?.textContent).toContain(
      'Carpetas jerárquicas completas en Actas y Firmas',
    );
    expect(el.querySelector('[data-testid="comparison-kept"]')?.textContent).toContain('.webp');

    // Switch comparison to PRO_PLUS -> shows gained priority support and zero lost benefits
    (el.querySelector('[data-testid="btn-compare-plan-PRO_PLUS"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="comparison-gained"]')?.textContent).toContain(
      'Soporte prioritario',
    );
    expect(el.querySelector('[data-testid="comparison-lost"]')?.textContent).toContain(
      'No pierdes ningún beneficio',
    );

    const liteReasons = el.querySelector('[data-testid="downgrade-reasons-LITE"]')?.textContent;
    expect(liteReasons).toContain('Tienes 8 técnicos activos');
    expect(liteReasons).toContain('Desactiva o elimina 3 técnicos');
    expect(liteReasons).toContain('Estás usando 12 GB');
    expect(liteReasons).toContain('Libera 2 GB');

    const liteBtn = el.querySelector('[data-testid="btn-select-plan-LITE"]') as HTMLButtonElement;
    expect(liteBtn.disabled).toBe(true);

    const proBtn = el.querySelector('[data-testid="btn-select-plan-PRO"]') as HTMLButtonElement;
    expect(proBtn.disabled).toBe(false);
    proBtn.click();
    fixture.detectChanges();

    const changeReq = httpMock.expectOne(`${apiBaseUrl}/billing/subscription/change-plan`);
    expect(changeReq.request.method).toBe('POST');
    expect(changeReq.request.body).toEqual({ targetPlan: 'PRO' });
    const checkout = {
      publicKey: 'pub_test',
      reference: 'FT-REN-1',
      amountInCents: 24_000_000,
      currency: 'COP',
      signature: 'sig-1',
      redirectUrl: 'https://fieldtasker.onrender.com/pago/exito',
    };
    changeReq.flush({
      success: true,
      data: {
        eligible: true,
        targetPlan: 'PRO',
        targetPlanName: 'Pro',
        isDowngrade: false,
        gainedBenefits: [],
        keptBenefits: [],
        lostBenefits: [],
        checkout,
      },
      timestamp: '2026-12-30T19:00:00.000Z',
    });

    expect(redirectSpy).toHaveBeenCalledWith(checkout);
  });

  it('displays server 409 DOWNGRADE_LIMIT_EXCEEDED reasons inline when server rejects plan change', () => {
    const fixture = TestBed.createComponent(BillingSubscriptionViewComponent);
    fixture.detectChanges();

    const overview = buildOverview();
    const allEligible = {
      ...overview,
      plans: overview.plans.map((p) => ({ ...p, eligible: true, reasons: [] })),
    };
    httpMock
      .expectOne(`${apiBaseUrl}/billing/subscription/overview`)
      .flush({ success: true, data: allEligible, timestamp: '2026-12-30T19:00:00.000Z' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="btn-select-plan-LITE"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    httpMock.expectOne(`${apiBaseUrl}/billing/subscription/change-plan`).flush(
      {
        success: false,
        statusCode: 409,
        code: 'DOWNGRADE_LIMIT_EXCEEDED',
        message: 'No cumples los límites para bajar de plan.',
        reasons: [
          {
            type: 'TECHNICIANS',
            current: 6,
            limit: 5,
            excess: 1,
            message: 'Desactiva 1 técnico activo antes de bajar de plan.',
          },
        ],
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    const errBox = el.querySelector('[data-testid="billing-change-error"]');
    expect(errBox?.textContent).toContain('Desactiva 1 técnico activo antes de bajar de plan.');
  });

  it('defaults ACTIVE subscription to Beneficios tab, renders 80%/95%/100% alerts across meters, and switches to Comparar planes tab', () => {
    const fixture = TestBed.createComponent(BillingSubscriptionViewComponent);
    fixture.detectChanges();

    const activeOverview = buildOverview({
      subscription: {
        planCode: 'PRO',
        planName: 'Pro',
        status: 'ACTIVE',
        expiresAt: '2027-01-25T00:00:00.000Z',
        daysRemaining: 26,
        isExpiringSoon: false,
        isExpired: false,
      },
      usage: {
        projects: 20, // 20/25 = 80% (warning)
        activeTechnicians: 19, // 19/20 = 95% (critical)
        activeSupervisors: 2, // 2/5 = 40% (normal)
        evidencesThisMonth: 2000, // 2000/2000 = 100% (full)
        storageUsedBytes: 48 * 1024 * 1024 * 1024, // 96% (critical)
        storageLimitBytes: 50 * 1024 * 1024 * 1024,
      },
    });

    httpMock
      .expectOne(`${apiBaseUrl}/billing/subscription/overview`)
      .flush({ success: true, data: activeOverview, timestamp: '2026-12-30T19:00:00.000Z' });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="billing-status-badge"]')?.textContent?.trim()).toBe(
      'ACTIVA',
    );
    expect(el.querySelector('[data-testid="billing-quota-projects"]')?.getAttribute('data-alert-level')).toBe('warning');
    expect(el.querySelector('[data-testid="billing-quota-technicians"]')?.getAttribute('data-alert-level')).toBe('critical');
    expect(el.querySelector('[data-testid="billing-quota-supervisors"]')?.getAttribute('data-alert-level')).toBe('normal');
    expect(el.querySelector('[data-testid="billing-quota-evidences"]')?.getAttribute('data-alert-level')).toBe('full');
    expect(el.querySelector('[data-testid="billing-storage-section"]')?.getAttribute('data-alert-level')).toBe('critical');
    expect(el.querySelector('[data-testid="billing-storage-section"]')?.textContent).toContain('95%');

    // Beneficios tab is active by default for ACTIVE plan
    expect(el.querySelector('[data-testid="current-plan-benefits-panel"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="current-benefits-included"]')?.textContent).toContain(
      'Carpetas jerárquicas completas en Actas y Firmas',
    );
    expect(el.querySelector('[data-testid="current-benefits-excluded"]')?.textContent).toContain(
      'Soporte prioritario',
    );
    expect(el.querySelector('[data-testid="plan-comparison-panel"]')).toBeNull();

    // Switch to Comparar planes / Downgrade tab
    (el.querySelector('[data-testid="tab-compare"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="current-plan-benefits-panel"]')).toBeNull();
    expect(el.querySelector('[data-testid="plan-comparison-panel"]')).not.toBeNull();
  });
});

describe('SubscriptionBlockedViewComponent (TECH / SUPERVISOR)', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SubscriptionBlockedViewComponent],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('shows exact non-admin lockout message with NO payment links', () => {
    const fixture = TestBed.createComponent(SubscriptionBlockedViewComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="subscription-blocked-message"]')?.textContent).toContain(
      'No puedes acceder a este proyecto porque la suscripción del administrador se encuentra vencida. Contacta al administrador de tu empresa para reactivar el acceso.',
    );
    expect(el.querySelector('a[href="/facturacion"]')).toBeNull();
    expect(el.querySelector('a[href="/billing"]')).toBeNull();
    expect(el.querySelector('a[href="/planes"]')).toBeNull();
  });
});
