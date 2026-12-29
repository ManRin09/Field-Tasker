import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';
import { API_BASE_URL } from './core/config/api.config';
import { apiResponseInterceptor } from './core/interceptors/api-response.interceptor';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { AuthService } from './core/services/auth.service';
import { BillingService } from './services/billing.service';
import { HomeViewComponent } from './views/home/home-view.component';
import { LoginViewComponent } from './views/login/login-view.component';
import { PlansViewComponent } from './views/plans/plans-view.component';
import { RegisterViewComponent } from './views/register/register-view.component';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render router outlet', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).not.toBeNull();
  });
});

describe('HomeViewComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomeViewComponent],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('should render all Home sections with hero image, 85% banner, and 5 benefits', () => {
    const fixture = TestBed.createComponent(HomeViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('h1')?.textContent).toContain(
      'Software de gestión en campo para empresas con cuadrillas técnicas.',
    );
    expect(compiled.querySelector('img[src="Hero%20img.webp"]')).not.toBeNull();
    expect(compiled.textContent).not.toContain('OT-4092');
    expect(compiled.textContent).toContain('85%');
    expect(compiled.textContent).toContain('Subiendo');
    expect(compiled.textContent).toContain('Subir foto');
    expect(compiled.textContent).toContain('Arrastre la foto aquí');
    expect(compiled.textContent).not.toContain('Evidencias del proyecto');
    expect(compiled.textContent).not.toContain('Orden de trabajo');
    expect(compiled.textContent).not.toContain('Foto de obra');
    expect(compiled.querySelector('[role="progressbar"]')).not.toBeNull();

    const benefitItems = compiled.querySelectorAll('#beneficios h3');
    expect(benefitItems.length).toBe(5);
    expect(compiled.querySelector('#acceso')?.textContent).toContain(
      'Ordene sus obras hoy mismo y agilice sus cobros.',
    );

    const planesLinks = compiled.querySelectorAll('a[href="/planes"]');
    expect(planesLinks.length).toBe(5);
    expect(compiled.querySelector('header a[href="/login"]')?.textContent).toContain(
      'Iniciar sesión',
    );
    expect(compiled.querySelector('header img')?.getAttribute('src')).toBe('screen.png');
    expect(compiled.querySelector('footer a[href="#demo"]')).toBeNull();
    expect(compiled.querySelector('a[href="/#beneficios"]')).not.toBeNull();
    expect(compiled.querySelector('a[href="/#acceso"]')).not.toBeNull();
  });
});

describe('PlansViewComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlansViewComponent],
      providers: [provideRouter(routes)],
    }).compileComponents();
  });

  it('should render the three rounded plan cards without billing toggle or bottom guarantees', () => {
    const fixture = TestBed.createComponent(PlansViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('h1')?.textContent).toContain(
      'Planes según el tamaño de tu operación',
    );
    const cards = compiled.querySelectorAll('article');
    expect(cards.length).toBe(3);
    cards.forEach((card) => {
      expect(card.classList.contains('rounded-lg')).toBe(true);
    });

    expect(compiled.textContent).toContain('RECOMENDADO');
    expect(compiled.textContent).toContain('$20');
    expect(compiled.textContent).toContain('$60');
    expect(compiled.textContent).toContain('$120');
    expect(compiled.textContent).toContain('Facturación mensual de $60');
    expect(compiled.querySelector('button[role="switch"]')).toBeNull();
    expect(compiled.textContent).not.toContain('Facturación anual');

    expect(compiled.querySelector('a[href="/registro?plan=basico"]')).not.toBeNull();
    expect(compiled.querySelector('a[href="/registro?plan=pro"]')).not.toBeNull();
    expect(compiled.querySelector('a[href="/registro?plan=pro-plus"]')).not.toBeNull();
    expect(compiled.textContent).toContain('*Las cuentas de técnico no deben pagar');
    expect(compiled.textContent).not.toContain('Configuración inmediata');
    expect(compiled.textContent).not.toContain('Cancelación flexible');
    expect(compiled.textContent).not.toContain('Soporte técnico incluido');
  });

  it('should navigate to /registro with selected plan when clicking a plan CTA', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    TestBed.inject(AuthService).clearSession();
    const harness = await RouterTestingHarness.create('/planes');
    const proLink = harness.routeNativeElement?.querySelector(
      'a[href="/registro?plan=pro"]',
    ) as HTMLAnchorElement;
    expect(proLink).not.toBeNull();

    proLink.click();
    await harness.fixture.whenStable();

    const router = TestBed.inject(Router);
    expect(router.url).toBe('/registro?plan=pro');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Registra tu empresa en FieldTasker',
    );
    expect(harness.routeNativeElement?.querySelector('#plan_code')).toBeNull();
    expect(
      harness.routeNativeElement?.querySelector('[data-testid="selected-plan-banner"]')?.textContent,
    ).toContain('Pro');
    expect(
      harness.routeNativeElement?.querySelector('[data-testid="selected-plan-banner"]')?.textContent,
    ).toContain('Wompi');
    expect(harness.routeNativeElement?.querySelector('#register_as_technician')).toBeNull();

    const httpMock = TestBed.inject(HttpTestingController);
    const apiBaseUrl = TestBed.inject(API_BASE_URL);
    const billingService = TestBed.inject(BillingService);
    const redirectSpy = vi
      .spyOn(billingService, 'redirectToWompiCheckout')
      .mockImplementation(() => undefined);

    const setInputValue = (selector: string, value: string): void => {
      const input = harness.routeNativeElement?.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    setInputValue('#company_name', 'Redes Pro S.A.S.');
    setInputValue('#admin_name', 'Ana Torres');
    setInputValue('#email', 'ana@redespro.com');
    setInputValue('#phone', '+57 300 555 0101');
    setInputValue('#password', 'ClaveSegura12!');
    setInputValue('#confirm_password', 'ClaveSegura12!');
    (harness.routeNativeElement?.querySelector('#terms') as HTMLInputElement).click();
    harness.fixture.detectChanges();

    (harness.routeNativeElement?.querySelector('#register-form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    harness.fixture.detectChanges();

    const req = httpMock.expectOne(`${apiBaseUrl}/billing/checkout-intents`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.planCode).toBe('PRO');
    const intentPayload = {
      publicKey: 'pub_test_pro',
      reference: 'FT-PRO-1',
      amountInCents: 24000000,
      currency: 'COP',
      signature: 'sig-pro',
      redirectUrl: 'http://localhost:4200/pago/exito',
    };
    req.flush({
      success: true,
      data: intentPayload,
      timestamp: '2026-12-26T22:00:00.000Z',
    });
    expect(redirectSpy).toHaveBeenCalledWith(intentPayload);
    httpMock.verify();
  });

  it('should render technician-only CTA on /planes and navigate to /registro?role=tech without billing', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    TestBed.inject(AuthService).clearSession();
    const httpMock = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create('/planes');
    const techLink = harness.routeNativeElement?.querySelector(
      '[data-testid="btn-register-tech"]',
    ) as HTMLAnchorElement;
    expect(techLink).not.toBeNull();
    expect(techLink.getAttribute('href')).toBe('/registro?role=tech');

    techLink.click();
    await harness.fixture.whenStable();

    const router = TestBed.inject(Router);
    expect(router.url).toBe('/registro?role=tech');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Registra tu cuenta de técnico',
    );
    expect(harness.routeNativeElement?.querySelector('#company_name')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('#confirm_password')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('#register_as_technician')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('#invite_code')).not.toBeNull();
    expect(
      harness.routeNativeElement?.querySelector('[data-testid="tech-only-badge"]')?.textContent,
    ).toContain('Sin cobro en Wompi');

    httpMock.verify();
  });
});

describe('RegisterViewComponent', () => {
  let httpMock: HttpTestingController;
  let billingService: BillingService;
  let apiBaseUrl: string;

  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [RegisterViewComponent],
      providers: [
        provideRouter(routes),
        provideHttpClient(
          withInterceptors([authInterceptor, apiResponseInterceptor, errorInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    billingService = TestBed.inject(BillingService);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => {
    httpMock.verify();
    sessionStorage.clear();
  });

  it('should render all form fields, toggle password visibility, and evaluate strength', () => {
    const fixture = TestBed.createComponent(RegisterViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('header img')?.getAttribute('src')).toBe('screen.png');
    expect(compiled.querySelector('a[href="/login"]')?.textContent).toContain(
      'Ya tengo cuenta · Iniciar sesión',
    );
    expect(compiled.querySelector('h1')?.textContent).toContain(
      'Registra tu empresa en FieldTasker',
    );
    expect(compiled.querySelector('#plan_code')).toBeNull();
    expect(compiled.querySelector('#company_name')).not.toBeNull();
    expect(compiled.querySelector('#admin_name')).not.toBeNull();
    expect(compiled.querySelector('#email')).not.toBeNull();
    expect(compiled.querySelector('#phone')).not.toBeNull();
    expect(compiled.querySelector('#location')).not.toBeNull();
    expect(compiled.querySelector('#register_as_technician')).not.toBeNull();
    expect(compiled.querySelector('#terms')).not.toBeNull();

    const passwordInput = compiled.querySelector('#password') as HTMLInputElement;
    const togglePasswordBtn = compiled.querySelector('#toggle-password') as HTMLButtonElement;
    const confirmInput = compiled.querySelector('#confirm_password') as HTMLInputElement;
    const toggleConfirmBtn = compiled.querySelector(
      '#toggle-confirm-password',
    ) as HTMLButtonElement;
    const strengthLabel = compiled.querySelector('#strength-label') as HTMLElement;

    expect(passwordInput.type).toBe('password');
    togglePasswordBtn.click();
    fixture.detectChanges();
    expect(passwordInput.type).toBe('text');

    expect(confirmInput.type).toBe('password');
    toggleConfirmBtn.click();
    fixture.detectChanges();
    expect(confirmInput.type).toBe('text');

    expect(strengthLabel.textContent?.trim()).toBe('Seguridad: sin ingresar');

    passwordInput.value = 'abcdefgh';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(strengthLabel.textContent?.trim()).toBe('Seguridad: básica');

    passwordInput.value = 'Abcdef12';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(strengthLabel.textContent?.trim()).toBe('Seguridad: media');

    passwordInput.value = 'Abcdef12!xyz';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(strengthLabel.textContent?.trim()).toBe('Seguridad: alta');
  });

  it('should call POST /billing/checkout-intents and redirect to Wompi checkout on valid admin submit', () => {
    const fixture = TestBed.createComponent(RegisterViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const redirectSpy = vi
      .spyOn(billingService, 'redirectToWompiCheckout')
      .mockImplementation(() => undefined);

    const setInputValue = (selector: string, value: string): void => {
      const input = compiled.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
    };

    setInputValue('#company_name', 'Redes y Seguridad del Norte S.A.');
    setInputValue('#admin_name', 'Carlos Mendoza');
    setInputValue('#email', 'carlos@tuempresa.com');
    setInputValue('#phone', '+52 55 1234 5678');
    setInputValue('#password', 'Abcdef12!xyz');
    setInputValue('#confirm_password', 'OtraClave123');
    fixture.detectChanges();

    expect(compiled.textContent).toContain('Las contraseñas no coinciden.');

    setInputValue('#confirm_password', 'Abcdef12!xyz');
    const termsCheckbox = compiled.querySelector('#terms') as HTMLInputElement;
    termsCheckbox.click();
    fixture.detectChanges();

    const form = compiled.querySelector('#register-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const req = httpMock.expectOne(`${apiBaseUrl}/billing/checkout-intents`);
    expect(req.request.method).toBe('POST');
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(req.request.body).toEqual({
      companyName: 'Redes y Seguridad del Norte S.A.',
      adminName: 'Carlos Mendoza',
      email: 'carlos@tuempresa.com',
      phone: '+52 55 1234 5678',
      password: 'Abcdef12!xyz',
      planCode: 'BASIC',
    });

    const intentPayload = {
      publicKey: 'pub_test_123456',
      reference: 'FT-1700000-ABC123',
      amountInCents: 8000000,
      currency: 'COP',
      signature: 'sha256-test-signature',
      redirectUrl: 'http://localhost:4200/pago/exito',
    };

    req.flush({
      success: true,
      data: intentPayload,
      timestamp: '2026-12-23T01:20:00.000Z',
    });
    fixture.detectChanges();

    expect(redirectSpy).toHaveBeenCalledWith(intentPayload);
    expect(billingService.buildWompiCheckoutUrl(intentPayload)).toBe(
      'https://checkout.wompi.co/p/?public-key=pub_test_123456&currency=COP&amount-in-cents=8000000&reference=FT-1700000-ABC123&signature:integrity=sha256-test-signature&redirect-url=http%3A%2F%2Flocalhost%3A4200%2Fpago%2Fexito',
    );
  });

  it('should display backend error message visibly when checkout intent fails', () => {
    const fixture = TestBed.createComponent(RegisterViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const setInputValue = (selector: string, value: string): void => {
      const input = compiled.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    setInputValue('#company_name', 'Redes del Norte');
    setInputValue('#admin_name', 'Carlos Mendoza');
    setInputValue('#email', 'carlos@tuempresa.com');
    setInputValue('#phone', '+57 300 000 0000');
    setInputValue('#password', 'Abcdef12!xyz');
    setInputValue('#confirm_password', 'Abcdef12!xyz');
    (compiled.querySelector('#terms') as HTMLInputElement).click();
    fixture.detectChanges();

    (compiled.querySelector('#register-form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();

    httpMock.expectOne(`${apiBaseUrl}/billing/checkout-intents`).flush(
      {
        success: false,
        statusCode: 409,
        message: 'El correo "carlos@tuempresa.com" ya pertenece a una cuenta activa.',
        path: '/billing/checkout-intents',
        requestId: 'req-dup',
      },
      { status: 409, statusText: 'Conflict' },
    );
    fixture.detectChanges();

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain(
      'ya pertenece a una cuenta activa',
    );
  });

  it('should show only name, email, phone, and password when registering as technician', () => {
    const fixture = TestBed.createComponent(RegisterViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const techCheckbox = compiled.querySelector('#register_as_technician') as HTMLInputElement;
    techCheckbox.click();
    fixture.detectChanges();

    expect(compiled.querySelector('#company_name')).toBeNull();
    expect(compiled.querySelector('#location')).toBeNull();
    expect(compiled.querySelector('#confirm_password')).toBeNull();

    expect(compiled.querySelector('#admin_name')).not.toBeNull();
    expect(compiled.querySelector('#email')).not.toBeNull();
    expect(compiled.querySelector('#phone')).not.toBeNull();
    expect(compiled.querySelector('#password')).not.toBeNull();
    expect(compiled.querySelector('button[type="submit"]')?.textContent).toContain(
      'Crear cuenta de técnico',
    );

    const setInputValue = (selector: string, value: string): void => {
      const input = compiled.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    setInputValue('#admin_name', 'Luis Ramírez');
    setInputValue('#email', 'luis.tecnico@empresa.com');
    setInputValue('#phone', '+57 300 123 4567');
    setInputValue('#password', 'ClaveTecnico12!');

    const termsCheckbox = compiled.querySelector('#terms') as HTMLInputElement;
    termsCheckbox.click();
    fixture.detectChanges();

    const form = compiled.querySelector('#register-form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(compiled.querySelector('[role="status"]')?.textContent).toContain('Luis Ramírez');
  });

  it('should call POST /projects/invites/join when technician submits with an invite code', () => {
    const fixture = TestBed.createComponent(RegisterViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const techCheckbox = compiled.querySelector('#register_as_technician') as HTMLInputElement;
    techCheckbox.click();
    fixture.detectChanges();

    const setInputValue = (selector: string, value: string): void => {
      const input = compiled.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    setInputValue('#admin_name', 'Mateo Díaz');
    setInputValue('#email', 'mateo.tecnico@empresa.com');
    setInputValue('#phone', '+57 310 999 8877');
    setInputValue('#password', 'ClaveTecnico12!');
    setInputValue('#invite_code', 'FTQR123456AB');
    (compiled.querySelector('#terms') as HTMLInputElement).click();
    fixture.detectChanges();

    (compiled.querySelector('#register-form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();

    const req = httpMock.expectOne(`${apiBaseUrl}/projects/invites/join`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      inviteCode: 'FTQR123456AB',
      fullName: 'Mateo Díaz',
      email: 'mateo.tecnico@empresa.com',
      phone: '+57 310 999 8877',
      password: 'ClaveTecnico12!',
      role: 'TECH',
    });

    req.flush({
      success: true,
      data: {
        userId: 'user-tech-99',
        tenantId: 'tenant-1',
        projectId: 'proj-1',
        projectName: 'Torre Norte',
        companyName: 'Redes del Norte',
        email: 'mateo.tecnico@empresa.com',
        role: 'TECH',
        requiresPayment: false,
      },
      timestamp: '2026-12-26T22:00:00.000Z',
    });
    fixture.detectChanges();

    const statusBox = compiled.querySelector('[role="status"]');
    expect(statusBox?.textContent).toContain('Mateo Díaz');
    expect(statusBox?.textContent).toContain('Torre Norte');
    expect(statusBox?.querySelector('a[href="/auth/login"]')?.textContent).toContain(
      'Ir a iniciar sesión',
    );
  });
});

describe('PaymentResultViewComponent', () => {
  let httpMock: HttpTestingController;
  let apiBaseUrl: string;

  beforeEach(async () => {
    vi.useFakeTimers();
    await TestBed.configureTestingModule({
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
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('polls PENDING_PAYMENT briefly, displays "Pago con éxito" with /auth/login CTA, and redirects without auto-login', async () => {
    const router = TestBed.inject(Router);
    const authService = TestBed.inject(AuthService);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const harness = await RouterTestingHarness.create('/pago/exito?reference=FT-TEST-OK-1');

    const firstReq = httpMock.expectOne(`${apiBaseUrl}/billing/checkout-intents/FT-TEST-OK-1/status`);
    expect(firstReq.request.method).toBe('GET');
    firstReq.flush({
      success: true,
      data: {
        reference: 'FT-TEST-OK-1',
        status: 'PENDING_PAYMENT',
        planCode: 'pro',
        amountInCents: 24000000,
        currency: 'COP',
        expiresAt: '2026-12-26T00:00:00.000Z',
        activated: false,
        tenantId: null,
        userId: null,
        transactionId: null,
        failureReason: null,
      },
      timestamp: '2026-12-25T16:10:00.000Z',
    });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Verificando tu pago',
    );

    vi.advanceTimersByTime(2500);

    const secondReq = httpMock.expectOne(
      `${apiBaseUrl}/billing/checkout-intents/FT-TEST-OK-1/status`,
    );
    secondReq.flush({
      success: true,
      data: {
        reference: 'FT-TEST-OK-1',
        status: 'COMPLETED',
        planCode: 'pro',
        amountInCents: 24000000,
        currency: 'COP',
        expiresAt: '2026-12-26T00:00:00.000Z',
        activated: true,
        tenantId: 'tenant-1',
        userId: 'user-1',
        transactionId: 'wompi-tx-1',
        failureReason: null,
      },
      timestamp: '2026-12-25T16:10:03.000Z',
    });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'Pago con éxito',
    );
    expect(harness.routeNativeElement?.querySelector('a[href="/auth/login"]')?.textContent).toContain(
      'Ir a iniciar sesión',
    );
    expect(authService.isSessionActive()).toBe(false);

    vi.advanceTimersByTime(5000);
    expect(navigateSpy).toHaveBeenCalledWith(['/auth/login']);
    expect(authService.isSessionActive()).toBe(false);
  });

  it('renders FAILED and EXPIRED states explicitly noting no account was created with retry button', async () => {
    const harness = await RouterTestingHarness.create('/billing/result?reference=FT-TEST-FAIL');

    httpMock
      .expectOne(`${apiBaseUrl}/billing/checkout-intents/FT-TEST-FAIL/status`)
      .flush({
        success: true,
        data: {
          reference: 'FT-TEST-FAIL',
          status: 'FAILED',
          planCode: 'basico',
          amountInCents: 8000000,
          currency: 'COP',
          expiresAt: '2026-12-26T00:00:00.000Z',
          activated: false,
          tenantId: null,
          userId: null,
          transactionId: 'wompi-tx-fail',
          failureReason: 'Pago DECLINED',
        },
        timestamp: '2026-12-25T16:11:00.000Z',
      });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'No se pudo completar el pago',
    );
    expect(harness.routeNativeElement?.textContent).toContain(
      'No se creó la cuenta de administrador',
    );
    expect(harness.routeNativeElement?.textContent).toContain('Pago DECLINED');
    expect(
      harness.routeNativeElement?.querySelector('a[href="/registro?plan=basico"]')?.textContent,
    ).toContain('Reintentar pago');

    await harness.navigateByUrl('/billing/result?reference=FT-TEST-EXP');
    httpMock
      .expectOne(`${apiBaseUrl}/billing/checkout-intents/FT-TEST-EXP/status`)
      .flush({
        success: true,
        data: {
          reference: 'FT-TEST-EXP',
          status: 'EXPIRED',
          planCode: 'basico',
          amountInCents: 8000000,
          currency: 'COP',
          expiresAt: '2026-12-25T10:00:00.000Z',
          activated: false,
          tenantId: null,
          userId: null,
          transactionId: null,
          failureReason: null,
        },
        timestamp: '2026-12-25T16:12:00.000Z',
      });
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain(
      'La orden de pago expiró',
    );
    expect(harness.routeNativeElement?.textContent).toContain(
      'No se creó la cuenta de administrador',
    );
    expect(
      harness.routeNativeElement?.querySelector('a[href="/registro?plan=basico"]')?.textContent,
    ).toContain('Reintentar pago');
  });
});

describe('JoinInviteViewComponent (unified auth flow and waiting room)', () => {
  let httpMock: HttpTestingController;
  let apiBaseUrl: string;
  let authService: AuthService;
  let router: Router;

  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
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
    authService.clearSession();
  });

  afterEach(() => {
    httpMock.verify();
    authService.clearSession();
    sessionStorage.clear();
  });

  it('Redirects unauthenticated invite link to main /login?invite=..., logs in, redeems, clears sessionStorage, and navigates to /join/espera', async () => {
    const harness = await RouterTestingHarness.create('/join?code=FT-TN-4092');
    await harness.fixture.whenStable();

    expect(router.url).toBe('/login?invite=FTTN4092');
    expect(sessionStorage.getItem('ft_pending_invite_code')).toBe('FTTN4092');

    const previewReq = httpMock.expectOne(
      `${apiBaseUrl}/projects/invites/preview?code=FTTN4092`,
    );
    expect(previewReq.request.method).toBe('GET');
    expect(previewReq.request.url).not.toContain('/billing');
    previewReq.flush({
      success: true,
      data: {
        valid: true,
        code: 'FTTN4092',
        plate: '409218',
        companyName: 'Redes Norte S.A.S.',
        projectName: 'Instalación Torre Norte',
        roleAssigned: 'TECH',
        requiresPayment: false,
      },
      timestamp: '2026-12-26T21:40:00.000Z',
    });
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    const inviteBanner = el.querySelector('[data-testid="login-invite-banner"]') as HTMLElement;
    expect(inviteBanner).not.toBeNull();
    expect(inviteBanner.textContent).toContain('Redes Norte S.A.S.');
    expect(inviteBanner.textContent).toContain('Instalación Torre Norte');
    expect(el.querySelector('a[href="/planes"]')).toBeNull();

    const setVal = (selector: string, val: string): void => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = val;
      input.dispatchEvent(new Event('input'));
    };
    setVal('#username', 'luis.campo@empresa.co');
    setVal('#password', 'ClaveCampo123!');
    (el.querySelector('#login-form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    harness.detectChanges();

    const loginReq = httpMock.expectOne(`${apiBaseUrl}/auth/login`);
    expect(loginReq.request.method).toBe('POST');
    expect(loginReq.request.withCredentials).toBe(true);
    loginReq.flush({
      success: true,
      data: {
        accessToken: 'jwt-tech-login',
        expiresIn: '8h',
        user: {
          userId: 'user-tech-1',
          tenantId: 'tenant-1',
          email: 'luis.campo@empresa.co',
          role: 'TECH',
          fullName: 'Luis Técnico',
        },
      },
      timestamp: '2026-12-26T21:40:05.000Z',
    });

    const redeemReq = httpMock.expectOne(`${apiBaseUrl}/projects/invites/redeem`);
    expect(redeemReq.request.method).toBe('POST');
    expect(redeemReq.request.withCredentials).toBe(true);
    expect(redeemReq.request.body).toEqual({ code: 'FTTN4092' });
    redeemReq.flush({
      success: true,
      data: {
        redeemed: true,
        inviteId: 'inv-1',
        companyId: 'tenant-1',
        companyName: 'Redes Norte S.A.S.',
        projectId: 'torre-norte',
        projectCode: 'PRJ-4092',
        projectName: 'Instalación Torre Norte',
        plate: '409218',
        roleAssigned: 'TECH',
        membershipStatus: 'PENDING',
        usesCount: 1,
        maxUses: 10,
      },
      timestamp: '2026-12-26T21:40:06.000Z',
    });
    await harness.fixture.whenStable();

    expect(sessionStorage.getItem('ft_pending_invite_code')).toBeNull();
    expect(router.url).toBe('/join/espera?code=FTTN4092');
    const statusReq = httpMock.expectOne(
      `${apiBaseUrl}/projects/invites/status?code=FTTN4092`,
    );
    expect(statusReq.request.withCredentials).toBe(true);
    statusReq.flush({
      success: true,
      data: {
        hasRequest: true,
        status: 'PENDING',
        projectId: 'torre-norte',
        projectCode: 'PRJ-4092',
        projectName: 'Instalación Torre Norte',
        companyName: 'Redes Norte S.A.S.',
        plate: '409218',
        role: 'TECH',
        requestedAt: '2026-12-26T21:40:06.000Z',
      },
      timestamp: '2026-12-26T21:40:06.000Z',
    });
    harness.detectChanges();

    const waitingEl = harness.routeNativeElement as HTMLElement;
    expect(waitingEl.textContent).toContain('Pendiente de aprobación');
    expect(waitingEl.textContent).toContain('Redes Norte S.A.S.');
    expect(waitingEl.textContent).toContain('Instalación Torre Norte');

    // Refresh status transitions to APPROVED
    (waitingEl.querySelector('[data-testid="btn-refresh-status"]') as HTMLButtonElement).click();
    harness.detectChanges();
    httpMock
      .expectOne(`${apiBaseUrl}/projects/invites/status?code=FTTN4092`)
      .flush({
        success: true,
        data: {
          hasRequest: true,
          status: 'APPROVED',
          projectId: 'torre-norte',
          projectCode: 'PRJ-4092',
          projectName: 'Instalación Torre Norte',
          companyName: 'Redes Norte S.A.S.',
          plate: '409218',
          role: 'TECH',
          requestedAt: '2026-12-26T21:40:06.000Z',
        },
        timestamp: '2026-12-26T21:41:00.000Z',
      });
    harness.detectChanges();

    expect(waitingEl.textContent).toContain('Acceso aprobado');
    expect(waitingEl.querySelector('a[href="/projects/torre-norte"]')?.textContent).toContain(
      'Ir al proyecto',
    );

    // Logout clears session and redirects to /auth/login
    (waitingEl.querySelector('[data-testid="btn-waiting-logout"]') as HTMLButtonElement).click();
    httpMock.expectOne(`${apiBaseUrl}/auth/logout`).flush({ loggedOut: true });
    await harness.fixture.whenStable();
    expect(router.url).toBe('/auth/login');
  });

  it('Toggles between main /login and /registro preserving invite without /planes or /billing, registers, saves JWT, clears sessionStorage, and navigates to /join/espera', async () => {
    const harness = await RouterTestingHarness.create('/unirse/409218');
    await harness.fixture.whenStable();

    expect(router.url).toBe('/login?invite=409218');
    httpMock.expectOne(`${apiBaseUrl}/projects/invites/preview?code=409218`).flush({
      success: true,
      data: {
        valid: true,
        code: 'FTTN4092',
        plate: '409218',
        companyName: 'Redes Norte S.A.S.',
        projectName: 'Instalación Torre Norte',
        roleAssigned: 'TECH',
        requiresPayment: false,
      },
      timestamp: '2026-12-26T21:40:00.000Z',
    });
    harness.detectChanges();

    const loginEl = harness.routeNativeElement as HTMLElement;
    expect(sessionStorage.getItem('ft_pending_invite_code')).toBe('FTTN4092');
    const createAccountLink = loginEl.querySelector(
      'header a[href="/registro?invite=FTTN4092"]',
    ) as HTMLAnchorElement;
    expect(createAccountLink).not.toBeNull();
    expect(createAccountLink.textContent).toContain('Crear cuenta gratis');

    createAccountLink.click();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/registro?invite=FTTN4092');

    httpMock.expectOne(`${apiBaseUrl}/projects/invites/preview?code=FTTN4092`).flush({
      success: true,
      data: {
        valid: true,
        code: 'FTTN4092',
        plate: '409218',
        companyName: 'Redes Norte S.A.S.',
        projectName: 'Instalación Torre Norte',
        roleAssigned: 'TECH',
        requiresPayment: false,
      },
      timestamp: '2026-12-26T21:40:01.000Z',
    });
    harness.detectChanges();

    const registerEl = harness.routeNativeElement as HTMLElement;
    expect(registerEl.querySelector('[data-testid="register-invite-banner"]')).not.toBeNull();
    expect(registerEl.querySelector('#company_name')).toBeNull();
    expect(registerEl.querySelector('#invite_code')).toBeNull();
    expect(
      registerEl.querySelector('[data-testid="register-to-login-invite"] a[href="/login?invite=FTTN4092"]'),
    ).not.toBeNull();

    // Toggling back to /login preserves the invite
    (
      registerEl.querySelector(
        '[data-testid="register-to-login-invite"] a',
      ) as HTMLAnchorElement
    ).click();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/login?invite=FTTN4092');
    httpMock.expectOne(`${apiBaseUrl}/projects/invites/preview?code=FTTN4092`).flush({
      success: true,
      data: {
        valid: true,
        code: 'FTTN4092',
        plate: '409218',
        companyName: 'Redes Norte S.A.S.',
        projectName: 'Instalación Torre Norte',
        roleAssigned: 'TECH',
        requiresPayment: false,
      },
      timestamp: '2026-12-26T21:40:02.000Z',
    });
    harness.detectChanges();

    (
      harness.routeNativeElement?.querySelector(
        '[data-testid="login-to-register-invite"] a',
      ) as HTMLAnchorElement
    ).click();
    await harness.fixture.whenStable();
    expect(router.url).toBe('/registro?invite=FTTN4092');
    httpMock.expectOne(`${apiBaseUrl}/projects/invites/preview?code=FTTN4092`).flush({
      success: true,
      data: {
        valid: true,
        code: 'FTTN4092',
        plate: '409218',
        companyName: 'Redes Norte S.A.S.',
        projectName: 'Instalación Torre Norte',
        roleAssigned: 'TECH',
        requiresPayment: false,
      },
      timestamp: '2026-12-26T21:40:03.000Z',
    });
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    const setVal = (selector: string, val: string): void => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = val;
      input.dispatchEvent(new Event('input'));
    };

    setVal('#admin_name', 'Luis Técnico');
    setVal('#email', 'luis.nuevo@empresa.co');
    setVal('#phone', '+57 300 555 0101');
    setVal('#password', 'ClaveCampo123!');
    (el.querySelector('#terms') as HTMLInputElement).click();
    harness.detectChanges();

    (el.querySelector('#register-form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    harness.detectChanges();

    const joinReq = httpMock.expectOne(`${apiBaseUrl}/projects/invites/join`);
    expect(joinReq.request.method).toBe('POST');
    expect(joinReq.request.url).not.toContain('/billing');
    expect(joinReq.request.withCredentials).toBe(true);
    expect(joinReq.request.body).toEqual({
      inviteCode: 'FTTN4092',
      fullName: 'Luis Técnico',
      email: 'luis.nuevo@empresa.co',
      phone: '+57 300 555 0101',
      password: 'ClaveCampo123!',
    });

    joinReq.flush({
      success: true,
      data: {
        userId: 'user-tech-new',
        tenantId: 'tenant-1',
        projectId: 'torre-norte',
        projectName: 'Instalación Torre Norte',
        companyName: 'Redes Norte S.A.S.',
        plate: '409218',
        email: 'luis.nuevo@empresa.co',
        role: 'TECH',
        membershipStatus: 'PENDING',
        accessToken: 'jwt-tech-new',
        expiresIn: '8h',
        requiresPayment: false,
      },
      timestamp: '2026-12-26T21:40:05.000Z',
    });
    await harness.fixture.whenStable();

    expect(authService.getAccessToken()).toBe('jwt-tech-new');
    expect(sessionStorage.getItem('ft_pending_invite_code')).toBeNull();
    expect(router.url).toBe('/join/espera?code=FTTN4092');

    httpMock
      .expectOne(`${apiBaseUrl}/projects/invites/status?code=FTTN4092`)
      .flush({
        success: true,
        data: {
          hasRequest: true,
          status: 'PENDING',
          projectId: 'torre-norte',
          projectCode: 'PRJ-4092',
          projectName: 'Instalación Torre Norte',
          companyName: 'Redes Norte S.A.S.',
          plate: '409218',
          role: 'TECH',
          requestedAt: '2026-12-26T21:40:05.000Z',
        },
        timestamp: '2026-12-26T21:40:05.000Z',
      });
    harness.detectChanges();

    expect(harness.routeNativeElement?.textContent).toContain('Pendiente de aprobación');
  });

  it('Authenticated user opening /join?code=... stays on /join, confirms, redeems APPROVED directly to /projects/:id, and clears sessionStorage', async () => {
    authService.setSession(
      {
        userId: 'user-tech-1',
        tenantId: 'tenant-1',
        email: 'luis.campo@empresa.co',
        role: 'TECH',
        fullName: 'Luis Técnico',
      },
      'jwt-existing-session',
    );
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const harness = await RouterTestingHarness.create('/join?code=FT-TN-4092');
    await harness.fixture.whenStable();

    expect(router.url).toBe('/join?code=FT-TN-4092');
    httpMock.expectOne(`${apiBaseUrl}/projects/invites/preview?code=FTTN4092`).flush({
      success: true,
      data: {
        valid: true,
        code: 'FTTN4092',
        plate: '409218',
        companyName: 'Redes Norte S.A.S.',
        projectName: 'Instalación Torre Norte',
        roleAssigned: 'TECH',
        requiresPayment: false,
      },
      timestamp: '2026-12-26T21:40:00.000Z',
    });
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    const confirmCard = el.querySelector('[data-testid="invite-confirm-card"]') as HTMLElement;
    expect(confirmCard).not.toBeNull();
    expect(confirmCard.textContent?.replace(/\s+/g, ' ').trim()).toContain(
      'La empresa "Redes Norte S.A.S." te ha invitado a unirte al proyecto: Instalación Torre Norte',
    );
    expect(el.querySelector('[data-testid="join-login-form"]')).toBeNull();
    expect(el.querySelector('[data-testid="join-register-form"]')).toBeNull();

    (el.querySelector('[data-testid="btn-invite-continue"]') as HTMLButtonElement).click();
    harness.detectChanges();

    const redeemReq = httpMock.expectOne(`${apiBaseUrl}/projects/invites/redeem`);
    expect(redeemReq.request.method).toBe('POST');
    expect(redeemReq.request.body).toEqual({ code: 'FTTN4092' });
    redeemReq.flush({
      success: true,
      data: {
        redeemed: true,
        inviteId: 'inv-1',
        companyId: 'tenant-1',
        companyName: 'Redes Norte S.A.S.',
        projectId: 'torre-norte',
        projectCode: 'PRJ-4092',
        projectName: 'Instalación Torre Norte',
        plate: '409218',
        roleAssigned: 'TECH',
        membershipStatus: 'APPROVED',
        usesCount: 1,
        maxUses: 10,
      },
      timestamp: '2026-12-26T21:40:06.000Z',
    });
    await harness.fixture.whenStable();

    expect(sessionStorage.getItem('ft_pending_invite_code')).toBeNull();
    expect(navigateSpy).toHaveBeenCalledWith(['/projects', 'torre-norte']);
  });
});

describe('LoginViewComponent', () => {
  let httpMock: HttpTestingController;
  let apiBaseUrl: string;

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LoginViewComponent],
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
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('renders only username, password with visibility toggle, and highlighted "Olvidé mi contraseña"', () => {
    const fixture = TestBed.createComponent(LoginViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('h1')?.textContent).toContain('Inicia sesión en FieldTasker');
    expect(compiled.querySelector('#username')).not.toBeNull();
    expect(compiled.querySelector('#password')).not.toBeNull();
    expect(compiled.querySelector('#company_name')).toBeNull();
    expect(compiled.querySelector('#phone')).toBeNull();
    expect(compiled.querySelector('#confirm_password')).toBeNull();

    const forgotLink = compiled.querySelector('#forgot-password-link') as HTMLAnchorElement;
    expect(forgotLink).not.toBeNull();
    expect(forgotLink.textContent).toContain('Olvidé mi contraseña');
    expect(forgotLink.classList.contains('text-ft-accent')).toBe(true);

    const passwordInput = compiled.querySelector('#password') as HTMLInputElement;
    const toggleBtn = compiled.querySelector('#toggle-password') as HTMLButtonElement;
    expect(passwordInput.type).toBe('password');
    toggleBtn.click();
    fixture.detectChanges();
    expect(passwordInput.type).toBe('text');
  });

  it('submits credentials to POST /auth/login and displays backend errors on 401', () => {
    const fixture = TestBed.createComponent(LoginViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const usernameInput = compiled.querySelector('#username') as HTMLInputElement;
    const passwordInput = compiled.querySelector('#password') as HTMLInputElement;
    usernameInput.value = 'carlos@tuempresa.com';
    usernameInput.dispatchEvent(new Event('input'));
    passwordInput.value = 'ClaveIncorrecta';
    passwordInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    (compiled.querySelector('#login-form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const failReq = httpMock.expectOne(`${apiBaseUrl}/auth/login`);
    expect(failReq.request.method).toBe('POST');
    expect(failReq.request.body).toEqual({
      email: 'carlos@tuempresa.com',
      password: 'ClaveIncorrecta',
    });
    failReq.flush(
      {
        success: false,
        statusCode: 401,
        message: 'Correo electrónico o contraseña incorrectos.',
        path: '/auth/login',
        requestId: 'req-login-401',
      },
      { status: 401, statusText: 'Unauthorized' },
    );
    fixture.detectChanges();

    expect(compiled.querySelector('[role="alert"]')?.textContent).toContain(
      'Correo electrónico o contraseña incorrectos.',
    );

    passwordInput.value = 'Abcdef12!xyz';
    passwordInput.dispatchEvent(new Event('input'));
    (compiled.querySelector('#login-form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
    const payload = btoa(
      JSON.stringify({
        sub: 'user-admin',
        tenantId: 'tenant-1',
        role: 'ADMIN',
        email: 'carlos@tuempresa.com',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    )
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');

    const okReq = httpMock.expectOne(`${apiBaseUrl}/auth/login`);
    expect(okReq.request.withCredentials).toBe(true);
    okReq.flush({
      success: true,
      data: {
        accessToken: `${header}.${payload}.sig`,
        tokenType: 'Bearer',
        expiresIn: '8h',
        user: {
          userId: 'user-admin',
          tenantId: 'tenant-1',
          fullName: 'Carlos Mendoza',
          email: 'carlos@tuempresa.com',
          role: 'ADMIN',
        },
      },
      timestamp: '2026-12-25T16:50:00.000Z',
    });
    fixture.detectChanges();

    expect(localStorage.length).toBe(0);
    expect(navigateSpy).toHaveBeenCalledWith('/projects');
  });
});
