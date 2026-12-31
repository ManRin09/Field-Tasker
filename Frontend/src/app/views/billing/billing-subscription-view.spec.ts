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
      activeTechnicians: 8,
      storageUsedBytes: 12 * 1024 * 1024 * 1024,
      storageLimitBytes: 50 * 1024 * 1024 * 1024,
    },
    plans: [
      {
        code: 'BASIC',
        name: 'Básico',
        tierOrder: 1,
        monthlyPriceUsd: 20,
        amountInCents: 8_000_000,
        currency: 'COP',
        storageBaseGb: 10,
        storageLimitBytes: 10 * 1024 * 1024 * 1024,
        maxTechnicians: 5,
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
        code: 'PRO',
        name: 'Pro',
        tierOrder: 2,
        monthlyPriceUsd: 60,
        amountInCents: 24_000_000,
        currency: 'COP',
        storageBaseGb: 50,
        storageLimitBytes: 50 * 1024 * 1024 * 1024,
        maxTechnicians: 20,
        isCurrentPlan: true,
        isDowngrade: false,
        eligible: true,
        reasons: [],
      },
      {
        code: 'PRO_PLUS',
        name: 'Pro Plus',
        tierOrder: 3,
        monthlyPriceUsd: 120,
        amountInCents: 48_000_000,
        currency: 'COP',
        storageBaseGb: 150,
        storageLimitBytes: 150 * 1024 * 1024 * 1024,
        maxTechnicians: null,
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

  it('displays expired banner, disables blocked downgrade CTA with exact TECHNICIANS and STORAGE reasons, and initiates Wompi checkout on eligible plan', () => {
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
    expect(el.querySelector('[data-testid="billing-expired-banner"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="billing-active-techs"]')?.textContent?.trim()).toBe('8');
    expect(el.querySelector('[data-testid="billing-storage-text"]')?.textContent).toContain('12 GB');

    const basicReasons = el.querySelector('[data-testid="downgrade-reasons-BASIC"]')?.textContent;
    expect(basicReasons).toContain('Tienes 8 técnicos activos');
    expect(basicReasons).toContain('Desactiva o elimina 3 técnicos');
    expect(basicReasons).toContain('Estás usando 12 GB');
    expect(basicReasons).toContain('Libera 2 GB');

    const basicBtn = el.querySelector('[data-testid="btn-select-plan-BASIC"]') as HTMLButtonElement;
    expect(basicBtn.disabled).toBe(true);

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
    (el.querySelector('[data-testid="btn-select-plan-BASIC"]') as HTMLButtonElement).click();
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
