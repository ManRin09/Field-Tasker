import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { routes } from '../app.routes';
import { API_BASE_URL } from './config/api.config';
import { HasRoleDirective } from './directives/has-role.directive';
import { apiResponseInterceptor } from './interceptors/api-response.interceptor';
import { authInterceptor } from './interceptors/auth.interceptor';
import { errorInterceptor } from './interceptors/error.interceptor';
import {
  ApiRequestError,
  AuthSessionUser,
  normalizeUserRole,
  UserRole,
} from './models/auth.model';
import { AuthService } from './services/auth.service';

function buildSessionUser(role: UserRole): AuthSessionUser {
  return {
    userId: `user-${role.toLowerCase()}`,
    tenantId: 'tenant-001',
    role,
    email: `${role.toLowerCase()}@empresa.com`,
    fullName: `Usuario ${role}`,
  };
}

describe('Core HTTP Interceptors (HttpOnly Cookie Auth)', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let router: Router;
  let apiBaseUrl: string;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(
          withInterceptors([authInterceptor, apiResponseInterceptor, errorInterceptor]),
        ),
        provideHttpClientTesting(),
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => {
    httpMock.verify();
    authService.clearSession();
    localStorage.clear();
  });

  it('should send HttpOnly cookie and in-memory Bearer JWT on internal endpoints, never write to localStorage, and unwrap API envelope', async () => {
    authService.setSession(buildSessionUser('ADMIN'), 'in-memory-jwt-123');
    expect(localStorage.length).toBe(0);

    const protectedPromise = firstValueFrom(http.get<{ ok: boolean }>(`${apiBaseUrl}/projects`));
    const protectedReq = httpMock.expectOne(`${apiBaseUrl}/projects`);
    expect(protectedReq.request.withCredentials).toBe(true);
    expect(protectedReq.request.headers.get('Authorization')).toBe('Bearer in-memory-jwt-123');
    protectedReq.flush({
      success: true,
      data: { ok: true },
      timestamp: '2026-12-23T00:00:00.000Z',
    });
    expect(await protectedPromise).toEqual({ ok: true });

    const checkoutPromise = firstValueFrom(
      http.post<{ reference: string }>(`${apiBaseUrl}/billing/checkout-intents`, {}),
    );
    const checkoutReq = httpMock.expectOne(`${apiBaseUrl}/billing/checkout-intents`);
    expect(checkoutReq.request.withCredentials).toBe(false);
    expect(checkoutReq.request.headers.has('Authorization')).toBe(false);
    checkoutReq.flush({ reference: 'FT-123' });
    expect(await checkoutPromise).toEqual({ reference: 'FT-123' });

    const externalPromise = firstValueFrom(
      http.get<{ status: string }>('https://sandbox.wompi.co/v1/transactions/123'),
    );
    const externalReq = httpMock.expectOne('https://sandbox.wompi.co/v1/transactions/123');
    expect(externalReq.request.withCredentials).toBe(false);
    expect(externalReq.request.headers.has('Authorization')).toBe(false);
    externalReq.flush({ status: 'APPROVED' });
    expect(await externalPromise).toEqual({ status: 'APPROVED' });
  });

  it('should hydrate session from HttpOnly cookie via GET /auth/me and clear cookie on logout()', async () => {
    authService.resetHydrationState();

    const hydratePromise = firstValueFrom(authService.hydrateSession());
    const meReq = httpMock.expectOne(`${apiBaseUrl}/auth/me`);
    expect(meReq.request.withCredentials).toBe(true);
    meReq.flush({
      success: true,
      data: {
        userId: 'user-admin',
        tenantId: 'tenant-001',
        fullName: 'Admin Cookie',
        email: 'admin@empresa.com',
        role: 'ADMIN',
      },
      timestamp: '2026-12-26T13:30:00.000Z',
    });

    const user = await hydratePromise;
    expect(user?.role).toBe('ADMIN');
    expect(authService.isSessionActive()).toBe(true);
    expect(localStorage.length).toBe(0);

    const logoutPromise = firstValueFrom(authService.logout());
    const logoutReq = httpMock.expectOne(`${apiBaseUrl}/auth/logout`);
    expect(logoutReq.request.method).toBe('POST');
    expect(logoutReq.request.withCredentials).toBe(true);
    logoutReq.flush({ success: true, data: { loggedOut: true }, timestamp: '2026-12-26T13:31:00.000Z' });
    await logoutPromise;

    expect(authService.isSessionActive()).toBe(false);
  });

  it('should clear session and redirect to /auth/login on 401 except for /auth/login', async () => {
    authService.setSession(buildSessionUser('ADMIN'));
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const loginAttempt = firstValueFrom(
      http.post(`${apiBaseUrl}/auth/login`, { email: 'a@b.com', password: 'wrong' }),
    );
    const loginReq = httpMock.expectOne(`${apiBaseUrl}/auth/login`);
    expect(loginReq.request.withCredentials).toBe(true);
    loginReq.flush(
      {
        success: false,
        statusCode: 401,
        message: 'Credenciales inválidas.',
        path: '/auth/login',
        requestId: 'req-login',
      },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(loginAttempt).rejects.toMatchObject({
      statusCode: 401,
      message: 'Credenciales inválidas.',
      requestId: 'req-login',
    });
    expect(authService.isSessionActive()).toBe(true);
    expect(navigateSpy).not.toHaveBeenCalled();

    const protectedCall = firstValueFrom(http.get(`${apiBaseUrl}/projects`));
    httpMock.expectOne(`${apiBaseUrl}/projects`).flush(
      {
        success: false,
        statusCode: 401,
        message: 'Token expirado.',
        path: '/projects',
        requestId: 'req-401',
      },
      { status: 401, statusText: 'Unauthorized' },
    );

    await expect(protectedCall).rejects.toBeInstanceOf(ApiRequestError);
    expect(authService.isSessionActive()).toBe(false);
    expect(navigateSpy).toHaveBeenCalledWith(['/auth/login'], {
      queryParams: { returnUrl: '/' },
    });
  });

  it('should keep session and redirect to /acceso-denegado on 403', async () => {
    authService.setSession(buildSessionUser('TECH'));
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const forbiddenCall = firstValueFrom(http.get(`${apiBaseUrl}/admin/users`));
    httpMock.expectOne(`${apiBaseUrl}/admin/users`).flush(
      {
        success: false,
        statusCode: 403,
        message: 'No tienes permisos suficientes.',
        path: '/admin/users',
        requestId: 'req-403',
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(forbiddenCall).rejects.toMatchObject({
      statusCode: 403,
      message: 'No tienes permisos suficientes.',
    });
    expect(authService.isSessionActive()).toBe(true);
    expect(navigateSpy).toHaveBeenCalledWith(['/acceso-denegado']);
  });

  it('should NOT redirect to /acceso-denegado on 403 PLAN_LIMIT_REACHED or FEATURE_NOT_AVAILABLE and preserve error metadata', async () => {
    authService.setSession(buildSessionUser('ADMIN'));
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const limitCall = firstValueFrom(http.post(`${apiBaseUrl}/projects`, { name: 'Obra 6' }));
    httpMock.expectOne(`${apiBaseUrl}/projects`).flush(
      {
        success: false,
        statusCode: 403,
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxProjects',
        message: 'Has alcanzado el límite máximo de proyectos incluidos en tu plan actual.',
        path: '/projects',
        requestId: 'req-limit-403',
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(limitCall).rejects.toMatchObject({
      statusCode: 403,
      code: 'PLAN_LIMIT_REACHED',
      limit: 'maxProjects',
    });
    expect(navigateSpy).not.toHaveBeenCalled();

    const featureCall = firstValueFrom(
      http.post(`${apiBaseUrl}/projects/torre-norte/qr-invite`, {}),
    );
    httpMock.expectOne(`${apiBaseUrl}/projects/torre-norte/qr-invite`).flush(
      {
        success: false,
        statusCode: 403,
        code: 'FEATURE_NOT_AVAILABLE',
        feature: 'canUseQrCheckIn',
        message: 'El acceso por QR no está incluido en tu plan actual.',
        path: '/projects/torre-norte/qr-invite',
        requestId: 'req-feature-403',
      },
      { status: 403, statusText: 'Forbidden' },
    );

    await expect(featureCall).rejects.toMatchObject({
      statusCode: 403,
      code: 'FEATURE_NOT_AVAILABLE',
      feature: 'canUseQrCheckIn',
    });
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('should redirect ADMIN to /facturacion?reason=expired and TECH/SUPERVISOR to /suscripcion-vencida on SUBSCRIPTION_EXPIRED', async () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    authService.setSession(buildSessionUser('ADMIN'));
    const adminCall = firstValueFrom(http.get(`${apiBaseUrl}/projects`));
    httpMock.expectOne(`${apiBaseUrl}/projects`).flush(
      {
        success: false,
        statusCode: 403,
        code: 'SUBSCRIPTION_EXPIRED',
        role: 'ADMIN',
        isAdmin: true,
        message: 'Tu suscripción se encuentra vencida.',
      },
      { status: 403, statusText: 'Forbidden' },
    );
    await expect(adminCall).rejects.toMatchObject({
      statusCode: 403,
      code: 'SUBSCRIPTION_EXPIRED',
      isAdmin: true,
    });
    expect(navigateSpy).toHaveBeenCalledWith(['/facturacion'], {
      queryParams: { reason: 'expired' },
    });

    navigateSpy.mockClear();

    for (const role of ['SUPERVISOR', 'TECH'] as const) {
      authService.setSession(buildSessionUser(role));
      const memberCall = firstValueFrom(http.get(`${apiBaseUrl}/projects`));
      httpMock.expectOne(`${apiBaseUrl}/projects`).flush(
        {
          success: false,
          statusCode: 403,
          code: 'SUBSCRIPTION_EXPIRED',
          role,
          isAdmin: false,
          message:
            'No puedes acceder a este proyecto porque la suscripción del administrador se encuentra vencida.',
        },
        { status: 403, statusText: 'Forbidden' },
      );
      await expect(memberCall).rejects.toMatchObject({
        statusCode: 403,
        code: 'SUBSCRIPTION_EXPIRED',
        isAdmin: false,
      });
      expect(navigateSpy).toHaveBeenCalledWith(['/suscripcion-vencida']);
      expect(navigateSpy).not.toHaveBeenCalledWith(['/facturacion'], expect.anything());
      expect(navigateSpy).not.toHaveBeenCalledWith(['/planes'], expect.anything());
      navigateSpy.mockClear();
    }
  });
});

describe('Core Route Guards', () => {
  let authService: AuthService;
  let httpMock: HttpTestingController;
  let router: Router;
  let apiBaseUrl: string;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    });
    authService = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => {
    httpMock.match(() => true).forEach((req) => {
      if (!req.cancelled) {
        req.flush({});
      }
    });
    authService.clearSession();
    localStorage.clear();
  });

  it('should hydrate via /auth/me on cold boot and redirect unauthenticated users to /auth/login with returnUrl', async () => {
    const harness = await RouterTestingHarness.create();
    const navPromise = harness.navigateByUrl('/admin');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const meReq = httpMock.expectOne(`${apiBaseUrl}/auth/me`);
    expect(meReq.request.withCredentials).toBe(true);
    meReq.flush(
      { success: false, statusCode: 401, message: 'No autenticado' },
      { status: 401, statusText: 'Unauthorized' },
    );
    await navPromise;
    expect(router.url).toBe('/auth/login?returnUrl=%2Fadmin');
  });

  it('should redirect authenticated users away from /auth/login, /login, and /registro based on role (ADMIN -> /projects)', async () => {
    authService.setSession(buildSessionUser('ADMIN'));
    const harness = await RouterTestingHarness.create('/auth/login');
    expect(router.url).toBe('/projects');

    await harness.navigateByUrl('/admin');
    expect(router.url).toBe('/projects');

    authService.setSession(buildSessionUser('SUPERVISOR'));
    await harness.navigateByUrl('/registro');
    expect(router.url).toBe('/projects');

    authService.setSession(buildSessionUser('TECH'));
    await harness.navigateByUrl('/login');
    expect(router.url).toBe('/projects');
  });

  it('should redirect authenticated users visiting /login or /registro with invite param to /join?code=...', async () => {
    authService.setSession(buildSessionUser('TECH'));
    const harness = await RouterTestingHarness.create('/login?invite=FT-TN-4092');
    expect(router.url).toBe('/join?code=FTTN4092');

    await harness.navigateByUrl('/registro?invite=409218');
    expect(router.url).toBe('/join?code=409218');
  });

  it('should enforce roleGuard for ADMIN, SUPERVISOR, and TECH', async () => {
    authService.setSession(buildSessionUser('TECH'));

    const harness = await RouterTestingHarness.create('/campo');
    expect(router.url).toBe('/campo');

    await harness.navigateByUrl('/proyectos');
    expect(router.url).toBe('/proyectos');

    await harness.navigateByUrl('/cuadrillas');
    expect(router.url).toBe('/acceso-denegado');

    authService.setSession(buildSessionUser('SUPERVISOR'));
    await harness.navigateByUrl('/proyectos');
    expect(router.url).toBe('/proyectos');

    await harness.navigateByUrl('/facturacion');
    expect(router.url).toBe('/acceso-denegado');
  });
});

@Component({
  standalone: true,
  imports: [HasRoleDirective],
  template: `
    <div *appHasRole="'Administrador'" data-testid="admin-only">Solo Admin</div>
    <div *appHasRole="['ADMIN', 'Supervisor']" data-testid="task-creators">Crear tarea</div>
    <div *appHasRole="['Administrador', 'Supervisor', 'Técnico']" data-testid="task-responders">
      Responder tarea
    </div>
  `,
})
class RoleDirectiveHostComponent {}

describe('HasRoleDirective & role normalization', () => {
  let authService: AuthService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [RoleDirectiveHostComponent],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    authService = TestBed.inject(AuthService);
  });

  afterEach(() => {
    authService.clearSession();
  });

  it('normalizes Spanish and English role aliases cleanly', () => {
    expect(normalizeUserRole('Administrador')).toBe('ADMIN');
    expect(normalizeUserRole('admin')).toBe('ADMIN');
    expect(normalizeUserRole('Supervisor')).toBe('SUPERVISOR');
    expect(normalizeUserRole('Técnico')).toBe('TECH');
    expect(normalizeUserRole('Tecnico')).toBe('TECH');
    expect(normalizeUserRole('Technician')).toBe('TECH');
    expect(normalizeUserRole('unknown')).toBeNull();
  });

  it('reactively shows/hides elements by JWT role claim', () => {
    const fixture = TestBed.createComponent(RoleDirectiveHostComponent);
    const el = fixture.nativeElement as HTMLElement;

    authService.setSession(buildSessionUser('TECH'));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="admin-only"]')).toBeNull();
    expect(el.querySelector('[data-testid="task-creators"]')).toBeNull();
    expect(el.querySelector('[data-testid="task-responders"]')).not.toBeNull();

    authService.setSession(buildSessionUser('SUPERVISOR'));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="admin-only"]')).toBeNull();
    expect(el.querySelector('[data-testid="task-creators"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="task-responders"]')).not.toBeNull();

    authService.setSession(buildSessionUser('ADMIN'));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="admin-only"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="task-creators"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="task-responders"]')).not.toBeNull();
  });
});
