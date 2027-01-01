import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../../app.routes';
import { API_BASE_URL } from '../../../core/config/api.config';
import { apiResponseInterceptor } from '../../../core/interceptors/api-response.interceptor';
import { authInterceptor } from '../../../core/interceptors/auth.interceptor';
import { errorInterceptor } from '../../../core/interceptors/error.interceptor';
import { AuthSessionUser, normalizeUserRole } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import { EntitlementsService } from '../../../services/entitlements.service';
import { GeolocationRequestError, GeolocationService } from '../../../services/geolocation.service';

function buildSessionUser(role: 'ADMIN' | 'SUPERVISOR' | 'TECH' | 'TECHNICIAN'): AuthSessionUser {
  const normalized = normalizeUserRole(role) ?? 'TECH';
  return {
    userId: `user-${normalized.toLowerCase()}`,
    tenantId: 'tenant-001',
    role: normalized,
    email: `${normalized.toLowerCase()}@redesnorte.co`,
    fullName: `Usuario ${normalized}`,
  };
}
function buildEntitlementsResponse(plan: 'LITE' | 'PRO' | 'PRO_PLUS' = 'PRO') {
  const isLite = plan === 'LITE';
  const isPlus = plan === 'PRO_PLUS';
  return {
    success: true,
    data: {
      plan,
      planName: isPlus ? 'PRO PLUS' : plan,
      status: 'ACTIVE',
      limits: {
        maxProjects: isPlus ? null : isLite ? 5 : 25,
        maxSupervisors: isPlus ? null : isLite ? 1 : 5,
        maxTechnicians: isPlus ? null : isLite ? 5 : 20,
        maxEvidencesPerMonth: isPlus ? null : isLite ? 200 : 2000,
      },
      usage: {
        projects: 3,
        supervisors: 1,
        technicians: 4,
        evidencesThisMonth: 19,
      },
      features: {
        canExportPdf: true,
        canUseQrCheckIn: !isLite,
        canConnectGoogleDrive: !isLite,
        customBranding: isPlus,
      },
    },
    timestamp: '2026-12-26T13:10:00.000Z',
  };
}

function buildProfileResponse(role: 'ADMIN' | 'SUPERVISOR' | 'TECH', tenantId = 'tenant-001') {
  return {
    success: true,
    data: {
      userId: `user-${role.toLowerCase()}`,
      tenantId,
      fullName: `Usuario ${role}`,
      email: `${role.toLowerCase()}@redesnorte.co`,
      phone: '+573001112233',
      role,
      isActive: true,
      tenant: {
        id: tenantId,
        name: 'Redes Norte S.A.S.',
        planCode: 'PRO',
        subscriptionStatus: 'ACTIVE',
      },
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
    },
    timestamp: '2026-12-25T17:40:00.000Z',
  };
}

function buildProjectDetailResponse(role: 'ADMIN' | 'SUPERVISOR' | 'TECH', tenantId = 'tenant-001') {
  return {
    success: true,
    data: {
      id: 'torre-norte',
      tenantId,
      code: 'PRJ-4092',
      name: 'Instalación Torre Norte',
      clientName: 'Consorcio Norte S.A.S.',
      description: 'Despliegue CCTV y fibra óptica.',
      status: 'ACTIVE',
      progressPercent: 68,
      assignedTechniciansCount: 4,
      signedActasCount: 2,
      evidencesCount: 19,
      qrInviteCode: role === 'ADMIN' ? 'FTTN4092' : null,
      qrJoinUrl: role === 'ADMIN' ? 'https://fieldtasker.onrender.com/join?code=FTTN4092' : null,
      qrDataUrl:
        role === 'ADMIN'
          ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
          : null,
      location: {
        address: 'Calle 127 #15-40',
        city: 'Bogotá',
        country: 'Colombia',
        latitude: 4.7039,
        longitude: -74.0417,
        referenceNotes: 'Portería contratistas',
      },
      crewMembers: [
        {
          userId: 'user-tech',
          fullName: 'Luis Técnico',
          email: 'tech@redesnorte.co',
          phone: '+573001112233',
          role: 'TECH',
          isActive: true,
        },
      ],
      pendingMembers:
        role === 'ADMIN'
          ? [
              {
                userId: 'user-pending',
                fullName: 'Ana Pendiente',
                email: 'ana@redesnorte.co',
                phone: '+573009998877',
                role: 'TECH',
                status: 'PENDING',
                requestedAt: '2026-12-26T12:00:00.000Z',
              },
            ]
          : [],
      tasks: [
        {
          id: 'tsk-1',
          title: 'Instalación de 6 cámaras domo IP',
          description: 'Perímetro norte',
          status: 'IN_PROGRESS',
          assignedToUserId: 'user-tech',
          assignedToName: 'Luis Técnico',
          updatedAt: '2026-12-25T12:00:00.000Z',
        },
      ],
      actas: [
        {
          id: 'acta-1',
          code: 'ACTA-4092-01',
          title: 'Entrega parcial CCTV',
          clientSignerName: 'Ing. Carlos Mendoza',
          signedAt: '2026-12-25T14:30:00.000Z',
          status: 'SIGNED',
          pdfUrl: '/projects/torre-norte/actas/acta-1/pdf',
        },
      ],
      evidences: [],
      activities: [
        {
          id: 'act-1',
          type: 'ACTA',
          actorName: 'Ing. Carlos Mendoza',
          summary: 'Firmó el acta ACTA-4092-01.',
          occurredAt: '2026-12-25T14:30:00.000Z',
        },
      ],
      tenantContext: {
        tenantId,
        companyName: 'Redes Norte S.A.S.',
        planCode: role === 'ADMIN' ? 'PRO' : null,
        subscriptionStatus: role === 'ADMIN' ? 'ACTIVE' : null,
      },
      permissions: {
        canEditProject: role === 'ADMIN',
        canDeleteProject: role === 'ADMIN',
        canManageSettings: role === 'ADMIN',
        canManageCrewQr: role === 'ADMIN',
        canManageMembers: role === 'ADMIN',
        canManageBilling: role === 'ADMIN',
        canAssignTasks: role === 'ADMIN' || role === 'SUPERVISOR',
        canUpdateAssignedTaskStatus: true,
        canUploadEvidence: true,
      },
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-25T14:30:00.000Z',
    },
    timestamp: '2026-12-25T17:40:00.000Z',
  };
}

describe('ProjectDetailViewComponent (Auth, JWT, Tenant & Role Matrix)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let entitlementsService: EntitlementsService;
  let router: Router;
  let apiBaseUrl: string;

  beforeEach(async () => {
    localStorage.clear();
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
    authService = TestBed.inject(AuthService);
    entitlementsService = TestBed.inject(EntitlementsService);
    router = TestBed.inject(Router);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => {
    httpMock.verify();
    entitlementsService.reset();
    authService.clearSession();
    localStorage.clear();
  });

  it('redirects unauthenticated visitor (no HttpOnly session cookie) to /auth/login with returnUrl', async () => {
    authService.clearSession();
    const harness = await RouterTestingHarness.create('/projects/torre-norte');
    expect(router.url).toBe('/auth/login?returnUrl=%2Fprojects%2Ftorre-norte');
    expect(harness.routeNativeElement?.textContent).not.toContain('Instalación Torre Norte');

    await harness.navigateByUrl('/projects/torre-norte/configuracion');
    expect(router.url).toBe('/auth/login?returnUrl=%2Fprojects%2Ftorre-norte%2Fconfiguracion');
  });

  it('loads real API data with HttpOnly cookie credentials for ADMIN and exposes QR modal, KPIs, actas, and Configuración', async () => {
    authService.setSession(buildSessionUser('ADMIN'));
    expect(localStorage.length).toBe(0);

    const harness = await RouterTestingHarness.create('/projects/torre-norte');
    expect(harness.routeNativeElement?.textContent).toContain('Validando sesión y permisos');
    expect(harness.routeNativeElement?.textContent).not.toContain('Instalación Torre Norte');

    const meReq = httpMock.expectOne(`${apiBaseUrl}/auth/me`);
    expect(meReq.request.withCredentials).toBe(true);
    expect(meReq.request.headers.has('Authorization')).toBe(false);
    const projectReq = httpMock.expectOne(`${apiBaseUrl}/projects/torre-norte`);
    expect(projectReq.request.withCredentials).toBe(true);
    const entitlementsReq = httpMock.expectOne(
      `${apiBaseUrl}/billing/entitlements?projectId=torre-norte`,
    );
    expect(entitlementsReq.request.withCredentials).toBe(true);

    meReq.flush(buildProfileResponse('ADMIN'));
    projectReq.flush(buildProjectDetailResponse('ADMIN'));
    entitlementsReq.flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.textContent).toContain('Instalación Torre Norte');
    expect(el.querySelector('header')?.textContent).not.toContain('EN EJECUCIÓN');
    expect(el.querySelector('#btn-quick-actions')).not.toBeNull();
    expect(el.textContent).toContain('Volver a Mis proyectos');
    expect(el.textContent).toContain('Avance');
    expect(el.textContent).toContain('68%');
    expect(el.textContent).toContain('Técnicos asignados');
    expect(el.textContent).toContain('Actas firmadas');
    expect(el.textContent).toContain('Fotos / Evidencias subidas');
    expect(el.textContent).toContain('Actas de este proyecto');
    expect(el.textContent).toContain('VER PDF');
    expect(el.textContent).toContain('Actividad en campo');
    expect(el.textContent).toContain('Configuración');
    expect(el.textContent).toContain('Plan Pro');
    expect(el.querySelector('[data-testid="current-plan-badge"]')?.textContent?.trim()).toBe('PRO');
    const managePlanLink = el.querySelector('[data-testid="btn-manage-plan"]') as HTMLAnchorElement;
    expect(managePlanLink).not.toBeNull();
    expect(managePlanLink.getAttribute('href')).toBe('/facturacion');
    expect(el.querySelector('a[href="/planes"]')).toBeNull();
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).toContain('3 / 25');
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).toContain('Técnicos (proyecto)');
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).toContain('4 / 20');
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).toContain('Supervisores (proyecto)');
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).toContain('1 / 5');

    const qrBtn = el.querySelector('#btn-invite-qr') as HTMLButtonElement;
    expect(qrBtn).not.toBeNull();
    expect(el.querySelector('[data-testid="btn-new-task"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="btn-task-evidence-form"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="btn-edit-task"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="btn-delete-task"]')).not.toBeNull();
    qrBtn.click();
    harness.detectChanges();
    expect(el.querySelector('#qr-panel')?.textContent).toContain('FTTN4092');
    expect(el.querySelector('#qr-panel')?.textContent).not.toContain('FT-TN-4092');
    const joinUrlEl = el.querySelector('[data-testid="qr-join-url"]') as HTMLElement;
    expect(joinUrlEl.textContent?.trim()).toBe(
      'https://fieldtasker.onrender.com/join?code=FTTN4092',
    );
    expect(joinUrlEl.classList.contains('whitespace-nowrap')).toBe(true);
    expect(joinUrlEl.classList.contains('truncate')).toBe(true);
    const qrImg = el.querySelector('[data-testid="qr-code-image"]') as HTMLImageElement;
    expect(qrImg).not.toBeNull();
    expect(qrImg.getAttribute('src')).toContain('data:image/png;base64,');
    const downloadBtn = el.querySelector('[data-testid="btn-download-qr"]') as HTMLButtonElement;
    expect(downloadBtn.disabled).toBe(false);
    expect(el.querySelector('#qr-panel')?.textContent).not.toContain('Regenerar QR');
    expect(el.textContent).not.toContain('Regenerar código QR');
  });

  it('enforces SUPERVISOR permissions: hides Configuración/QR/billing/task-delete, allows task create & respond, blocks /configuracion route', async () => {
    authService.setSession(buildSessionUser('SUPERVISOR'));

    const harness = await RouterTestingHarness.create('/projects/torre-norte');
    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileResponse('SUPERVISOR'));
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('SUPERVISOR'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.textContent).toContain('Instalación Torre Norte');
    expect(el.querySelector('[data-testid="btn-new-task"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="btn-task-evidence-form"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="btn-edit-task"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="btn-delete-task"]')).not.toBeNull();
    expect(el.querySelector('#btn-invite-qr')).toBeNull();
    expect(el.querySelector('a[href="/projects/torre-norte/cuadrillas"]')).toBeNull();
    expect(el.querySelector('a[href="/projects/torre-norte/configuracion"]')).toBeNull();
    expect(el.querySelector('a[href="/facturacion"]')).toBeNull();

    await harness.navigateByUrl('/projects/torre-norte/cuadrillas');
    expect(router.url).toBe('/acceso-denegado');

    await harness.navigateByUrl('/projects/torre-norte/configuracion');
    expect(router.url).toBe('/acceso-denegado');
  });

  it('allows ADMIN to approve/reject pending members and remove approved crew members in Cuadrillas y QR', async () => {
    authService.setSession(buildSessionUser('ADMIN'));

    const harness = await RouterTestingHarness.create('/projects/torre-norte/cuadrillas');
    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileResponse('ADMIN'));
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('ADMIN'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="pending-members-section"]')?.textContent).toContain(
      'Ana Pendiente',
    );
    expect(el.querySelector('[data-testid="approved-members-section"]')?.textContent).toContain(
      'Luis Técnico',
    );

    // Approve pending member
    (el.querySelector('[data-testid="btn-approve-member"]') as HTMLButtonElement).click();
    harness.detectChanges();
    const approveReq = httpMock.expectOne(
      `${apiBaseUrl}/projects/torre-norte/members/user-pending/approve`,
    );
    expect(approveReq.request.method).toBe('PATCH');
    approveReq.flush({
      success: true,
      data: { projectId: 'torre-norte', userId: 'user-pending', status: 'APPROVED', role: 'TECH' },
      timestamp: '2026-12-26T16:00:00.000Z',
    });
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('ADMIN'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();
    expect(el.textContent).toContain('Solicitud de Ana Pendiente aprobada.');

    // Approve hitting per-project limit (403 PLAN_LIMIT_REACHED maxTechnicians) shows upgrade notice
    (el.querySelector('[data-testid="btn-approve-member"]') as HTMLButtonElement).click();
    harness.detectChanges();
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte/members/user-pending/approve`)
      .flush(
        {
          success: false,
          statusCode: 403,
          code: 'PLAN_LIMIT_REACHED',
          limit: 'maxTechnicians',
          message: 'Has alcanzado el límite máximo de técnicos aprobados en este proyecto.',
          path: '/projects/torre-norte/members/user-pending/approve',
          requestId: 'req-tech-limit',
        },
        { status: 403, statusText: 'Forbidden' },
      );
    harness.detectChanges();
    expect(el.querySelector('[data-testid="plan-upgrade-notice"]')?.textContent).toContain(
      'técnicos aprobados en este proyecto',
    );

    // Reject pending member
    (el.querySelector('[data-testid="btn-reject-member"]') as HTMLButtonElement).click();
    harness.detectChanges();
    const rejectReq = httpMock.expectOne(
      `${apiBaseUrl}/projects/torre-norte/members/user-pending/reject`,
    );
    expect(rejectReq.request.method).toBe('PATCH');
    rejectReq.flush({
      success: true,
      data: { projectId: 'torre-norte', userId: 'user-pending', status: 'REJECTED', role: 'TECH' },
      timestamp: '2026-12-26T16:01:00.000Z',
    });
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('ADMIN'));
    harness.detectChanges();
    expect(el.textContent).toContain('Solicitud de Ana Pendiente rechazada.');

    // Change approved member role TECH -> SUPERVISOR
    const roleSelect = el.querySelector('[data-testid="select-member-role"]') as HTMLSelectElement;
    expect(roleSelect).not.toBeNull();
    expect(roleSelect.value).toBe('TECH');
    roleSelect.value = 'SUPERVISOR';
    roleSelect.dispatchEvent(new Event('change'));
    harness.detectChanges();

    const roleReq = httpMock.expectOne(
      `${apiBaseUrl}/projects/torre-norte/members/user-tech/role`,
    );
    expect(roleReq.request.method).toBe('PATCH');
    expect(roleReq.request.body).toEqual({ role: 'SUPERVISOR' });
    roleReq.flush({
      success: true,
      data: {
        projectId: 'torre-norte',
        userId: 'user-tech',
        previousRole: 'TECH',
        role: 'SUPERVISOR',
        changed: true,
      },
      timestamp: '2026-12-26T16:01:30.000Z',
    });
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('ADMIN'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();
    expect(el.textContent).toContain('Rol de Luis Técnico actualizado a Supervisor.');

    // Plan limit reached (403 PLAN_LIMIT_REACHED) reverts selector and shows upgrade notice
    roleSelect.value = 'SUPERVISOR';
    roleSelect.dispatchEvent(new Event('change'));
    harness.detectChanges();
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte/members/user-tech/role`)
      .flush(
        {
          success: false,
          statusCode: 403,
          code: 'PLAN_LIMIT_REACHED',
          limit: 'maxSupervisors',
          message: 'Has alcanzado el límite máximo de supervisores incluidos en tu plan actual.',
          path: '/projects/torre-norte/members/user-tech/role',
          requestId: 'req-sup-limit',
        },
        { status: 403, statusText: 'Forbidden' },
      );
    harness.detectChanges();
    expect(roleSelect.value).toBe('TECH');
    expect(el.querySelector('[data-testid="plan-upgrade-notice"]')?.textContent).toContain(
      'supervisores',
    );

    // Toggle approved member active -> inactive strictly within this project
    const toggleActiveBtn = el.querySelector(
      '[data-testid="btn-toggle-member-active"]',
    ) as HTMLButtonElement;
    expect(toggleActiveBtn).not.toBeNull();
    expect(toggleActiveBtn.textContent?.trim()).toBe('Desactivar');
    toggleActiveBtn.click();
    harness.detectChanges();

    const statusReq = httpMock.expectOne(
      `${apiBaseUrl}/projects/torre-norte/members/user-tech/status`,
    );
    expect(statusReq.request.method).toBe('PATCH');
    expect(statusReq.request.body).toEqual({ isActive: false });
    statusReq.flush({
      success: true,
      data: {
        projectId: 'torre-norte',
        userId: 'user-tech',
        role: 'TECH',
        isActive: false,
        changed: true,
      },
      timestamp: '2026-12-26T16:01:45.000Z',
    });
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('ADMIN'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();
    expect(el.textContent).toContain('Se desactivó a Luis Técnico en este proyecto.');

    // Remove approved member from project
    (el.querySelector('[data-testid="btn-remove-member"]') as HTMLButtonElement).click();
    harness.detectChanges();
    const removeReq = httpMock.expectOne(
      `${apiBaseUrl}/projects/torre-norte/members/user-tech`,
    );
    expect(removeReq.request.method).toBe('DELETE');
    removeReq.flush({
      success: true,
      data: { removed: true, projectId: 'torre-norte', userId: 'user-tech' },
      timestamp: '2026-12-26T16:02:00.000Z',
    });
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('ADMIN'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();
    expect(el.textContent).toContain('Se revocó el acceso de Luis Técnico a este proyecto.');
  });

  it('restricts TECHNICIAN to Actas y Firmas, Evidencias y Fotos, and Ubicación en campo, redirecting from Resumen and hiding billing/QR/admin controls', async () => {
    authService.setSession(buildSessionUser('TECHNICIAN'));

    const harness = await RouterTestingHarness.create('/projects/torre-norte');
    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileResponse('TECH'));
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('TECH'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();

    httpMock
      .expectOne(`${apiBaseUrl}/actas-y-firmas/folders?projectId=torre-norte`)
      .flush({
        success: true,
        data: {
          currentFolder: null,
          breadcrumbs: [{ id: null, name: 'Actas y Firmas' }],
          folders: [],
          files: [],
          allFolders: [],
        },
        timestamp: '2026-12-30T19:00:00.000Z',
      });
    harness.detectChanges();

    expect(router.url).toBe('/projects/torre-norte/actas');
    const el = harness.routeNativeElement as HTMLElement;
    expect(el.textContent).toContain('Actas y Firmas del proyecto');
    expect(el.textContent).toContain('*Las cuentas de técnico no deben pagar*');

    const navSections = Array.from(el.querySelectorAll('nav a[data-section]')).map((a) =>
      a.getAttribute('data-section'),
    );
    expect(navSections).toEqual(['tareas', 'actas', 'evidencias', 'ubicacion']);

    expect(el.querySelector('#btn-invite-qr')).toBeNull();
    expect(el.querySelector('[data-testid="plan-usage-panel"]')).toBeNull();
    expect(el.querySelector('a[href="/projects/torre-norte/configuracion"]')).toBeNull();
    expect(el.querySelector('a[href="/projects/torre-norte/cuadrillas"]')).toBeNull();
    expect(el.querySelector('a[href="/facturacion"]')).toBeNull();

    await harness.navigateByUrl('/projects/torre-norte/cuadrillas');
    expect(router.url).toBe('/acceso-denegado');

    await harness.navigateByUrl('/projects/torre-norte/configuracion');
    expect(router.url).toBe('/acceso-denegado');
  });

  it('blocks rendering project data when tenantId does not match authenticated user', async () => {
    authService.setSession(buildSessionUser('ADMIN'));

    const harness = await RouterTestingHarness.create('/projects/torre-norte');
    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileResponse('ADMIN', 'tenant-001'));
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('ADMIN', 'tenant-999'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.textContent).toContain('Acceso denegado');
    expect(el.textContent).not.toContain('Instalación Torre Norte');
  });

  it('shows inline plan upgrade notice on 403 FEATURE_NOT_AVAILABLE without breaking navigation', async () => {
    authService.setSession(buildSessionUser('ADMIN'));

    const harness = await RouterTestingHarness.create('/projects/torre-norte/cuadrillas');
    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileResponse('ADMIN'));
    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte`)
      .flush(buildProjectDetailResponse('ADMIN'));
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('LITE'));
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="current-plan-badge"]')?.textContent?.trim()).toBe(
      'LITE',
    );
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).toContain('3 / 5');
    expect(el.textContent).not.toContain('Regenerar código QR');

    (el.querySelector('[data-testid="btn-approve-member"]') as HTMLButtonElement).click();
    harness.detectChanges();

    httpMock
      .expectOne(`${apiBaseUrl}/projects/torre-norte/members/user-pending/approve`)
      .flush(
        {
          success: false,
          statusCode: 403,
          code: 'FEATURE_NOT_AVAILABLE',
          feature: 'canUseQrCheckIn',
          message:
            'La generación y descarga de códigos QR está disponible únicamente en los planes PRO y PRO PLUS.',
          path: '/projects/torre-norte/members/user-pending/approve',
          requestId: 'req-qr-basic',
        },
        { status: 403, statusText: 'Forbidden' },
      );
    harness.detectChanges();

    expect(router.url).toBe('/projects/torre-norte/cuadrillas');
    const notice = el.querySelector('[data-testid="plan-upgrade-notice"]');
    expect(notice?.textContent).toContain('Función no incluida en tu plan actual');
    expect(notice?.textContent).toContain('Actualizar a PRO');
  });

  it('auto-reports TECH location when teamLocationTrackingEnabled is true and GPS is allowed', async () => {
    vi.spyOn(TestBed.inject(GeolocationService), 'getCurrentPosition').mockResolvedValueOnce({
      latitude: 4.711,
      longitude: -74.0721,
      accuracy: 9,
    });
    authService.setSession(buildSessionUser('TECHNICIAN'));

    const base = buildProjectDetailResponse('TECH');
    const trackingProject = {
      ...base,
      data: {
        ...base.data,
        settings: {
          fileLimitEnabled: false,
          fileMaxSizeMb: null,
          photoLimitEnabled: false,
          photoMaxSizeMb: null,
          projectLocationEnabled: false,
          projectLatitude: null,
          projectLongitude: null,
          projectAddress: '',
          teamLocationTrackingEnabled: true,
        },
      },
    };

    const harness = await RouterTestingHarness.create('/projects/torre-norte/tareas');
    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileResponse('TECH'));
    httpMock.expectOne(`${apiBaseUrl}/projects/torre-norte`).flush(trackingProject);
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    await harness.fixture.whenStable();
    harness.detectChanges();

    const postLoc = httpMock.expectOne(`${apiBaseUrl}/projects/torre-norte/locations/me`);
    expect(postLoc.request.method).toBe('POST');
    expect(postLoc.request.body).toEqual({
      latitude: 4.711,
      longitude: -74.0721,
      accuracy: 9,
    });
    postLoc.flush({
      success: true,
      data: {
        userId: 'user-tech',
        fullName: 'Luis Técnico',
        email: 'tech@redesnorte.co',
        role: 'TECH',
        latitude: 4.711,
        longitude: -74.0721,
        accuracy: 9,
        recordedAt: '2027-01-01T18:00:00.000Z',
      },
      timestamp: '2027-01-01T18:00:00.000Z',
    });
  });

  it('shows discreet non-blocking notice without obstructing tasks when GPS permission is denied', async () => {
    vi.spyOn(TestBed.inject(GeolocationService), 'getCurrentPosition').mockRejectedValueOnce(
      new GeolocationRequestError('PERMISSION_DENIED', 'Permiso denegado.'),
    );
    authService.setSession(buildSessionUser('TECHNICIAN'));

    const base = buildProjectDetailResponse('TECH');
    const trackingProject = {
      ...base,
      data: {
        ...base.data,
        settings: {
          fileLimitEnabled: false,
          fileMaxSizeMb: null,
          photoLimitEnabled: false,
          photoMaxSizeMb: null,
          projectLocationEnabled: false,
          projectLatitude: null,
          projectLongitude: null,
          projectAddress: '',
          teamLocationTrackingEnabled: true,
        },
      },
    };

    const harness = await RouterTestingHarness.create('/projects/torre-norte/tareas');
    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileResponse('TECH'));
    httpMock.expectOne(`${apiBaseUrl}/projects/torre-norte`).flush(trackingProject);
    httpMock
      .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
      .flush(buildEntitlementsResponse('PRO'));
    await harness.fixture.whenStable();
    harness.detectChanges();

    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="location-tracking-notice"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="project-tasks-section"]')).not.toBeNull();
  });

  it.each([
    'http://localhost:4200/join?code=FTTN4092',
    'http://127.0.0.1:4200/join?code=FTTN4092',
    'http://0.0.0.0:4200/join?code=FTTN4092',
    'http://equipo.local/join?code=FTTN4092',
    null,
  ])(
    'replaces empty or local qrJoinUrl (%s) with https://fieldtasker.onrender.com in the QR modal',
    async (badUrl) => {
      authService.setSession(buildSessionUser('ADMIN'));
      const harness = await RouterTestingHarness.create('/projects/torre-norte');

      httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileResponse('ADMIN'));
      const detail = buildProjectDetailResponse('ADMIN');
      httpMock.expectOne(`${apiBaseUrl}/projects/torre-norte`).flush({
        ...detail,
        data: { ...detail.data, qrJoinUrl: badUrl },
      });
      httpMock
        .expectOne(`${apiBaseUrl}/billing/entitlements?projectId=torre-norte`)
        .flush(buildEntitlementsResponse('PRO'));
      harness.detectChanges();

      const el = harness.routeNativeElement as HTMLElement;
      (el.querySelector('#btn-invite-qr') as HTMLButtonElement).click();
      harness.detectChanges();

      const joinUrlEl = el.querySelector('[data-testid="qr-join-url"]') as HTMLElement;
      expect(joinUrlEl.textContent?.trim()).toBe(
        'https://fieldtasker.onrender.com/join?code=FTTN4092',
      );
      expect(joinUrlEl.classList.contains('whitespace-nowrap')).toBe(true);
      expect(joinUrlEl.classList.contains('truncate')).toBe(true);
    },
  );
});
