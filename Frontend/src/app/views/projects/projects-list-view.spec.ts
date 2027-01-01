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
import { EntitlementsService } from '../../services/entitlements.service';
import { GeolocationRequestError, GeolocationService } from '../../services/geolocation.service';
import { ProjectsListViewComponent } from './projects-list-view.component';

function buildProfileEnvelope(role: 'ADMIN' | 'SUPERVISOR' | 'TECH' = 'ADMIN') {
  return {
    success: true,
    data: {
      userId: 'user-admin',
      tenantId: 'tenant-1',
      fullName: 'Carlos Mendoza',
      email: 'carlos@redesenergia.co',
      phone: '+573001112233',
      role,
      isActive: true,
      tenant: {
        id: 'tenant-1',
        name: 'Redes & Energía S.A.S.',
        planCode: 'PRO',
        subscriptionStatus: 'ACTIVE',
      },
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-26T10:00:00.000Z',
    },
    timestamp: '2026-12-26T19:00:00.000Z',
  };
}

function buildEntitlementsEnvelope(projectsUsed = 2) {
  return {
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
      usage: {
        projects: projectsUsed,
        supervisors: 1,
        technicians: 4,
        evidencesThisMonth: 12,
      },
      features: {
        canExportPdf: true,
        canUseQrCheckIn: true,
        canConnectGoogleDrive: true,
        customBranding: false,
      },
    },
    timestamp: '2026-12-26T19:00:00.000Z',
  };
}

function buildProjectsEnvelope() {
  const nowIso = new Date().toISOString();
  return {
    success: true,
    data: [
      {
        id: 'prj-1',
        tenantId: 'tenant-1',
        code: 'PRJ-0482',
        name: 'Instalación Torre Norte',
        clientName: 'Consorcio Norte',
        description: 'Fibra óptica y CCTV perimetral',
        status: 'ACTIVE',
        progressPercent: 78,
        assignedTechniciansCount: 4,
        crewInitials: ['JM', 'CR', 'LP', 'AV'],
        signedActasCount: 2,
        lastActaCode: '#FT-0482',
        evidencesCount: 10,
        city: 'Barranquilla',
        address: 'Zona Franca',
        country: 'Colombia',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'prj-2',
        tenantId: 'tenant-1',
        code: 'PRJ-0479',
        name: 'Subestación Sur',
        clientName: 'Energía del Valle',
        description: 'Mantenimiento tableros',
        status: 'PENDING_SIGNATURE',
        progressPercent: 95,
        assignedTechniciansCount: 3,
        crewInitials: ['DG', 'MS', 'KT'],
        signedActasCount: 1,
        lastActaCode: '#FT-0479',
        evidencesCount: 5,
        city: 'Medellín',
        address: 'Sede Sur',
        country: 'Colombia',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    timestamp: nowIso,
  };
}

describe('ProjectsListViewComponent (Real API CRUD + JWT + Rounded UI)', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;
  let entitlementsService: EntitlementsService;
  let apiBaseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectsListViewComponent],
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
    apiBaseUrl = TestBed.inject(API_BASE_URL);

    authService.setSession(
      {
        userId: 'user-admin',
        tenantId: 'tenant-1',
        role: 'ADMIN',
        email: 'carlos@redesenergia.co',
        fullName: 'Carlos Mendoza',
      },
      'jwt-admin-token',
    );
  });

  afterEach(() => {
    httpMock.verify();
    entitlementsService.reset();
    authService.clearSession();
  });

  it('loads real projects, company profile, and entitlements with Bearer JWT + applies rounded UI, circular avatars, and clean footer', () => {
    const fixture = TestBed.createComponent(ProjectsListViewComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="projects-loading"]')).not.toBeNull();

    const meReq = httpMock.expectOne(`${apiBaseUrl}/auth/me`);
    expect(meReq.request.headers.get('Authorization')).toBe('Bearer jwt-admin-token');
    expect(meReq.request.withCredentials).toBe(true);

    const listReq = httpMock.expectOne(`${apiBaseUrl}/projects`);
    expect(listReq.request.headers.get('Authorization')).toBe('Bearer jwt-admin-token');

    const entReq = httpMock.expectOne(`${apiBaseUrl}/billing/entitlements`);
    expect(entReq.request.headers.get('Authorization')).toBe('Bearer jwt-admin-token');

    meReq.flush(buildProfileEnvelope('ADMIN'));
    listReq.flush(buildProjectsEnvelope());
    entReq.flush(buildEntitlementsEnvelope(2));
    fixture.detectChanges();

    expect(el.querySelector('#project-count')?.textContent?.trim()).toBe('2 proyectos');
    expect(el.textContent).toContain('Redes & Energía S.A.S.');
    expect(el.textContent).toContain('Plan PRO');
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).not.toContain(
      'ACTIVE',
    );
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).toContain(
      'Hasta 20 / proyecto',
    );
    expect(el.querySelector('[data-testid="plan-usage-panel"]')?.textContent).toContain(
      'Hasta 5 / proyecto',
    );
    const managePlanLink = el.querySelector('[data-testid="btn-manage-plan"]') as HTMLAnchorElement;
    expect(managePlanLink).not.toBeNull();
    expect(managePlanLink.getAttribute('href')).toBe('/facturacion');
    expect(el.querySelector('[data-testid="plan-usage-panel"] a[href="/planes"]')).toBeNull();
    expect(el.querySelector('[data-filter="all"]')?.textContent).toContain('Todos');
    expect(el.querySelector('[data-filter="en-ejecucion"]')?.textContent).toContain('En ejecución');
    expect(el.querySelector('[data-filter="por-firmar"]')?.textContent).toContain('Por firmar');
    expect(el.querySelector('[data-filter="cerrado"]')?.textContent).toContain('Cerrados');

    // Footer must NOT include the removed left tagline
    const footer = el.querySelector('footer');
    expect(footer?.textContent).not.toContain('FIELDTASKER · CONTROL DE OPERACIONES EN CAMPO');
    expect(footer?.textContent).toContain('Redes & Energía S.A.S.');

    // Circular avatars in header & crew
    expect(el.querySelector('#header-company-avatar')?.classList.contains('rounded-full')).toBe(
      true,
    );
    const crewAvatars = el.querySelectorAll('.crew-avatar');
    expect(crewAvatars.length).toBe(7);
    crewAvatars.forEach((avatar) => expect(avatar.classList.contains('rounded-full')).toBe(true));

    // Subtle rounded corners on cards, header buttons, filter tabs, and search bar
    expect(el.querySelector('#project-search')?.classList.contains('rounded-md')).toBe(true);
    expect(el.querySelector('#btn-new-project-header')?.classList.contains('rounded-md')).toBe(
      true,
    );
    expect(el.querySelector('#card-create-project')?.classList.contains('rounded-lg')).toBe(true);
    el.querySelectorAll('.filter-tab').forEach((tab) =>
      expect(tab.classList.contains('rounded-md')).toBe(true),
    );
    el.querySelectorAll('.project-card').forEach((card) =>
      expect(card.classList.contains('rounded-lg')).toBe(true),
    );
  });

  it('queries backend API on status filter tab click and handles Create, Edit, and Delete project CRUD', () => {
    const fixture = TestBed.createComponent(ProjectsListViewComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileEnvelope('ADMIN'));
    httpMock.expectOne(`${apiBaseUrl}/projects`).flush(buildProjectsEnvelope());
    httpMock.expectOne(`${apiBaseUrl}/billing/entitlements`).flush(buildEntitlementsEnvelope(2));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;

    // 1. Filter by "Por firmar" -> queries GET /projects?status=PENDING_SIGNATURE
    (el.querySelector('[data-filter="por-firmar"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    const filterReq = httpMock.expectOne(`${apiBaseUrl}/projects?status=PENDING_SIGNATURE`);
    expect(filterReq.request.method).toBe('GET');
    filterReq.flush({
      success: true,
      data: [buildProjectsEnvelope().data[1]],
      timestamp: new Date().toISOString(),
    });
    fixture.detectChanges();
    expect(el.querySelectorAll('.project-card').length).toBe(1);

    // 2. Create project via modal -> POST /projects
    (el.querySelector('#card-create-project') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="project-crud-modal"]')).not.toBeNull();

    const setVal = (selector: string, value: string): void => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    setVal('#prj_name', 'Planta Solar Caribe');
    setVal('#prj_city', 'Cartagena');
    setVal('#prj_scope', 'Instalación inversores y tableros');
    fixture.detectChanges();

    (el.querySelector('[data-testid="project-crud-modal"] form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();

    const createReq = httpMock.expectOne(`${apiBaseUrl}/projects`);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.headers.get('Authorization')).toBe('Bearer jwt-admin-token');
    expect(createReq.request.body).toMatchObject({
      name: 'Planta Solar Caribe',
      city: 'Cartagena',
      description: 'Instalación inversores y tableros',
      status: 'ACTIVE',
    });
    createReq.flush({
      success: true,
      data: { id: 'prj-3', name: 'Planta Solar Caribe' },
      timestamp: new Date().toISOString(),
    });

    // Refresh calls after create
    httpMock
      .expectOne(`${apiBaseUrl}/projects?status=PENDING_SIGNATURE`)
      .flush({ success: true, data: [buildProjectsEnvelope().data[1]], timestamp: new Date().toISOString() });
    httpMock.expectOne(`${apiBaseUrl}/billing/entitlements`).flush(buildEntitlementsEnvelope(3));
    fixture.detectChanges();

    // 3. Edit project -> PATCH /projects/prj-2
    (el.querySelector('[data-testid="btn-edit-project"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    setVal('#prj_name', 'Subestación Sur Fase 2');
    (el.querySelector('[data-testid="project-crud-modal"] form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    fixture.detectChanges();

    const editReq = httpMock.expectOne(`${apiBaseUrl}/projects/prj-2`);
    expect(editReq.request.method).toBe('PATCH');
    expect(editReq.request.body).toMatchObject({ name: 'Subestación Sur Fase 2' });
    editReq.flush({
      success: true,
      data: { id: 'prj-2', name: 'Subestación Sur Fase 2' },
      timestamp: new Date().toISOString(),
    });
    httpMock
      .expectOne(`${apiBaseUrl}/projects?status=PENDING_SIGNATURE`)
      .flush({ success: true, data: [buildProjectsEnvelope().data[1]], timestamp: new Date().toISOString() });
    httpMock.expectOne(`${apiBaseUrl}/billing/entitlements`).flush(buildEntitlementsEnvelope(3));
    fixture.detectChanges();

    // 4. Delete project -> DELETE /projects/prj-2
    (el.querySelector('[data-testid="btn-delete-project"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="project-delete-modal"]')).not.toBeNull();
    (el.querySelector('[data-testid="btn-confirm-delete-project"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const delReq = httpMock.expectOne(`${apiBaseUrl}/projects/prj-2`);
    expect(delReq.request.method).toBe('DELETE');
    expect(delReq.request.headers.get('Authorization')).toBe('Bearer jwt-admin-token');
    delReq.flush({
      success: true,
      data: { deleted: true, projectId: 'prj-2' },
      timestamp: new Date().toISOString(),
    });
    httpMock.expectOne(`${apiBaseUrl}/billing/entitlements`).flush(buildEntitlementsEnvelope(2));
    fixture.detectChanges();

    expect(el.querySelectorAll('.project-card').length).toBe(0);
    expect(el.querySelector('[data-testid="projects-empty-state"]')).not.toBeNull();
  });

  it('hides create, edit, and delete project controls for SUPERVISOR and TECH roles', () => {
    for (const role of ['SUPERVISOR', 'TECH'] as const) {
      authService.setSession(
        {
          userId: `user-${role.toLowerCase()}`,
          tenantId: 'tenant-1',
          role,
          email: `${role.toLowerCase()}@redesenergia.co`,
          fullName: `Usuario ${role}`,
        },
        `jwt-${role.toLowerCase()}-token`,
      );

      const fixture = TestBed.createComponent(ProjectsListViewComponent);
      fixture.detectChanges();

      httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileEnvelope(role));
      httpMock.expectOne(`${apiBaseUrl}/projects`).flush(buildProjectsEnvelope());
      httpMock
        .expectOne(`${apiBaseUrl}/billing/entitlements`)
        .flush(buildEntitlementsEnvelope(2));
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelectorAll('.project-card').length).toBe(2);
      expect(el.querySelector('#btn-new-project-header')).toBeNull();
      expect(el.querySelector('#card-create-project')).toBeNull();
      expect(el.querySelector('[data-testid="btn-edit-project"]')).toBeNull();
      expect(el.querySelector('[data-testid="btn-delete-project"]')).toBeNull();
      if (role === 'TECH') {
        expect(el.querySelector('[data-testid="plan-usage-panel"]')).toBeNull();
      } else {
        expect(el.querySelector('[data-testid="plan-usage-panel"]')).not.toBeNull();
      }

      fixture.destroy();
    }
  });

  it('captures GPS coordinates when creating a project and still allows creating without location when permission is denied', async () => {
    vi.spyOn(TestBed.inject(GeolocationService), 'getCurrentPosition')
      .mockResolvedValueOnce({ latitude: 4.711, longitude: -74.0721, accuracy: 8 })
      .mockRejectedValueOnce(
        new GeolocationRequestError('PERMISSION_DENIED', 'Permiso de ubicación denegado.'),
      );
    const fixture = TestBed.createComponent(ProjectsListViewComponent);
    fixture.detectChanges();

    httpMock.expectOne(`${apiBaseUrl}/auth/me`).flush(buildProfileEnvelope('ADMIN'));
    httpMock.expectOne(`${apiBaseUrl}/projects`).flush(buildProjectsEnvelope());
    httpMock.expectOne(`${apiBaseUrl}/billing/entitlements`).flush(buildEntitlementsEnvelope(2));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const setVal = (selector: string, value: string): void => {
      const input = el.querySelector(selector) as HTMLInputElement;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };

    // Case 1: GPS accepted
    (el.querySelector('#card-create-project') as HTMLButtonElement).click();
    fixture.detectChanges();
    setVal('#prj_name', 'Sede Norte GPS');
    setVal('#prj_city', 'Bogotá');
    (el.querySelector('[data-testid="btn-create-detect-location"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="create-location-coords"]')?.textContent).toContain('4.711');
    (el.querySelector('[data-testid="project-crud-modal"] form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    const req1 = httpMock.expectOne(`${apiBaseUrl}/projects`);
    expect(req1.request.body).toMatchObject({
      name: 'Sede Norte GPS',
      projectLocationEnabled: true,
      projectLatitude: 4.711,
      projectLongitude: -74.0721,
    });
    req1.flush({ success: true, data: { id: 'prj-gps', name: 'Sede Norte GPS' }, timestamp: new Date().toISOString() });
    httpMock.expectOne(`${apiBaseUrl}/projects`).flush(buildProjectsEnvelope());
    httpMock.expectOne(`${apiBaseUrl}/billing/entitlements`).flush(buildEntitlementsEnvelope(3));
    fixture.detectChanges();

    // Case 2: GPS denied -> shows clear notice, still allows creating without location
    (el.querySelector('#card-create-project') as HTMLButtonElement).click();
    fixture.detectChanges();
    setVal('#prj_name', 'Sede Sin GPS');
    setVal('#prj_city', 'Cali');
    (el.querySelector('[data-testid="btn-create-detect-location"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="create-location-error"]')?.textContent).toContain(
      'Permiso de ubicación denegado.',
    );
    (el.querySelector('[data-testid="project-crud-modal"] form') as HTMLFormElement).dispatchEvent(
      new Event('submit'),
    );
    const req2 = httpMock.expectOne(`${apiBaseUrl}/projects`);
    expect(req2.request.body).toMatchObject({
      name: 'Sede Sin GPS',
      projectLocationEnabled: false,
      projectLatitude: null,
      projectLongitude: null,
    });
    req2.flush({ success: true, data: { id: 'prj-no-gps', name: 'Sede Sin GPS' }, timestamp: new Date().toISOString() });
    httpMock.expectOne(`${apiBaseUrl}/projects`).flush(buildProjectsEnvelope());
    httpMock.expectOne(`${apiBaseUrl}/billing/entitlements`).flush(buildEntitlementsEnvelope(4));
  });
});
