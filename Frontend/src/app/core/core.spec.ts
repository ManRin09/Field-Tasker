import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { routes } from '../app.routes';
import { apiResponseInterceptor } from './interceptors/api-response.interceptor';
import { authInterceptor } from './interceptors/auth.interceptor';
import { errorInterceptor } from './interceptors/error.interceptor';
import { ApiRequestError, UserRole } from './models/auth.model';
import { AuthService } from './services/auth.service';

function buildUnsignedJwt(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `${header}.${body}.signature`;
}

function buildValidToken(role: UserRole): string {
  return buildUnsignedJwt({
    sub: `user-${role.toLowerCase()}`,
    tenantId: 'tenant-001',
    role,
    email: `${role.toLowerCase()}@empresa.com`,
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
}

describe('Core HTTP Interceptors', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let router: Router;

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
  });

  afterEach(() => {
    httpMock.verify();
    authService.clearSession();
    localStorage.clear();
  });

  it('should attach Bearer token only on protected internal endpoints and unwrap API envelope', async () => {
    const token = buildValidToken('ADMIN');
    authService.setSession(token);

    const protectedPromise = firstValueFrom(
      http.get<{ ok: boolean }>('http://localhost:3000/projects'),
    );
    const protectedReq = httpMock.expectOne('http://localhost:3000/projects');
    expect(protectedReq.request.headers.get('Authorization')).toBe(`Bearer ${token}`);
    protectedReq.flush({
      success: true,
      data: { ok: true },
      timestamp: '2026-12-23T00:00:00.000Z',
    });
    expect(await protectedPromise).toEqual({ ok: true });

    const checkoutPromise = firstValueFrom(
      http.post<{ reference: string }>('http://localhost:3000/billing/checkout-intents', {}),
    );
    const checkoutReq = httpMock.expectOne('http://localhost:3000/billing/checkout-intents');
    expect(checkoutReq.request.headers.has('Authorization')).toBe(false);
    checkoutReq.flush({ reference: 'FT-123' });
    expect(await checkoutPromise).toEqual({ reference: 'FT-123' });

    const externalPromise = firstValueFrom(
      http.get<{ status: string }>('https://sandbox.wompi.co/v1/transactions/123'),
    );
    const externalReq = httpMock.expectOne('https://sandbox.wompi.co/v1/transactions/123');
    expect(externalReq.request.headers.has('Authorization')).toBe(false);
    externalReq.flush({ status: 'APPROVED' });
    expect(await externalPromise).toEqual({ status: 'APPROVED' });
  });

  it('should clear session and redirect to /login on 401 except for /auth/login', async () => {
    authService.setSession(buildValidToken('ADMIN'));
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const loginAttempt = firstValueFrom(
      http.post('http://localhost:3000/auth/login', { email: 'a@b.com', password: 'wrong' }),
    );
    httpMock.expectOne('http://localhost:3000/auth/login').flush(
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

    const protectedCall = firstValueFrom(http.get('http://localhost:3000/projects'));
    httpMock.expectOne('http://localhost:3000/projects').flush(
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
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/' } });
  });

  it('should keep session and redirect to /acceso-denegado on 403', async () => {
    authService.setSession(buildValidToken('TECH'));
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const forbiddenCall = firstValueFrom(http.get('http://localhost:3000/admin/users'));
    httpMock.expectOne('http://localhost:3000/admin/users').flush(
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
});

describe('Core Route Guards', () => {
  let authService: AuthService;
  let router: Router;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes)],
    });
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    authService.clearSession();
    localStorage.clear();
  });

  it('should redirect unauthenticated users from protected routes to /login with returnUrl', async () => {
    await RouterTestingHarness.create('/admin');
    expect(router.url).toBe('/login?returnUrl=%2Fadmin');
  });

  it('should redirect authenticated users away from /login and /registro based on role', async () => {
    authService.setSession(buildValidToken('ADMIN'));
    const harness = await RouterTestingHarness.create('/login');
    expect(router.url).toBe('/admin');

    authService.setSession(buildValidToken('SUPERVISOR'));
    await harness.navigateByUrl('/registro');
    expect(router.url).toBe('/proyectos');
  });

  it('should enforce roleGuard for ADMIN, SUPERVISOR, and TECH', async () => {
    authService.setSession(buildValidToken('TECH'));

    const harness = await RouterTestingHarness.create('/campo');
    expect(router.url).toBe('/campo');

    await harness.navigateByUrl('/proyectos');
    expect(router.url).toBe('/acceso-denegado');

    authService.setSession(buildValidToken('SUPERVISOR'));
    await harness.navigateByUrl('/proyectos');
    expect(router.url).toBe('/proyectos');

    await harness.navigateByUrl('/facturacion');
    expect(router.url).toBe('/acceso-denegado');
  });
});
