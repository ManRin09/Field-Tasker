import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/config/api.config';
import type { ProjectDetail } from '../../../models/project-detail.model';
import { GeolocationRequestError, GeolocationService } from '../../../services/geolocation.service';
import { ProjectSettingsSectionComponent } from './project-settings-section.component';

function buildProject(trackingEnabled = false): ProjectDetail {
  return {
    id: 'prj-1',
    tenantId: 't-1',
    code: 'PRJ-01',
    name: 'Torre Norte',
    clientName: 'Cliente Demo',
    description: 'Descripción inicial',
    status: 'ACTIVE',
    progressPercent: 25,
    assignedTechniciansCount: 1,
    signedActasCount: 0,
    evidencesCount: 0,
    qrInviteCode: null,
    location: {
      address: 'Calle 100',
      city: 'Bogotá',
      country: 'Colombia',
      latitude: null,
      longitude: null,
      referenceNotes: '',
    },
    crewMembers: [],
    tasks: [],
    actas: [],
    evidences: [],
    activities: [],
    tenantContext: {
      tenantId: 't-1',
      companyName: 'Redes Norte',
      planCode: 'PRO',
      subscriptionStatus: 'ACTIVE',
    },
    settings: {
      fileLimitEnabled: false,
      fileMaxSizeMb: null,
      photoLimitEnabled: false,
      photoMaxSizeMb: null,
      projectLocationEnabled: false,
      projectLatitude: null,
      projectLongitude: null,
      projectAddress: 'Calle 100',
      teamLocationTrackingEnabled: trackingEnabled,
    },
    permissions: {
      canEditProject: true,
      canDeleteProject: true,
      canManageSettings: true,
      canManageCrewQr: true,
      canManageBilling: true,
      canAssignTasks: true,
      canUpdateAssignedTaskStatus: true,
      canUploadEvidence: true,
    },
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  };
}

describe('ProjectSettingsSectionComponent', () => {
  let httpMock: HttpTestingController;
  let apiBaseUrl: string;
  let geoSpy: { getCurrentPosition: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    geoSpy = {
      getCurrentPosition: vi.fn().mockResolvedValue({
        latitude: 4.711,
        longitude: -74.0721,
        accuracy: 10,
      }),
    };

    await TestBed.configureTestingModule({
      imports: [ProjectSettingsSectionComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: GeolocationService, useValue: geoSpy },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('toggles FILE and PHOTO limits independently, validates > 0, saves description alone, and detects GPS', async () => {
    const fixture = TestBed.createComponent(ProjectSettingsSectionComponent);
    fixture.componentRef.setInput('project', buildProject(false));
    fixture.componentRef.setInput('canEdit', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const fileInput = el.querySelector('[data-testid="input-project-file-max-mb"]') as HTMLInputElement;
    const photoInput = el.querySelector('[data-testid="input-project-photo-max-mb"]') as HTMLInputElement;
    expect(fileInput.disabled).toBe(true);
    expect(photoInput.disabled).toBe(true);
    expect(el.querySelector('[data-testid="team-locations-panel"]')).toBeNull();

    // Save description alone
    const descInput = el.querySelector('[data-testid="input-project-description"]') as HTMLTextAreaElement;
    descInput.value = 'Alcance actualizado';
    descInput.dispatchEvent(new Event('input'));
    (el.querySelector('[data-testid="btn-save-project-description"]') as HTMLButtonElement).click();

    const descReq = httpMock.expectOne(`${apiBaseUrl}/projects/prj-1/settings`);
    expect(descReq.request.method).toBe('PATCH');
    expect(descReq.request.body).toEqual({ description: 'Alcance actualizado' });
    descReq.flush({ ...buildProject(false), description: 'Alcance actualizado' });
    fixture.detectChanges();

    // Enable FILE limit with invalid 0 -> shows error before PATCH
    const fileToggle = el.querySelector('[data-testid="toggle-project-file-limit"]') as HTMLInputElement;
    fileToggle.checked = true;
    fileToggle.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fileInput.disabled).toBe(false);
    expect(photoInput.disabled).toBe(true);

    fileInput.value = '0';
    fileInput.dispatchEvent(new Event('input'));
    (el.querySelector('[data-testid="btn-save-project-settings"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="project-settings-error"]')?.textContent).toContain('FILE');

    // Valid independent limits + GPS detection + enable team tracking
    fileInput.value = '12';
    fileInput.dispatchEvent(new Event('input'));
    const photoToggle = el.querySelector('[data-testid="toggle-project-photo-limit"]') as HTMLInputElement;
    photoToggle.checked = true;
    photoToggle.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    photoInput.value = '2';
    photoInput.dispatchEvent(new Event('input'));

    const locToggle = el.querySelector('[data-testid="toggle-project-location"]') as HTMLInputElement;
    locToggle.checked = true;
    locToggle.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    (el.querySelector('[data-testid="btn-settings-detect-location"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="settings-coords-readout"]')?.textContent).toContain('4.711');

    const teamToggle = el.querySelector('[data-testid="toggle-team-location-tracking"]') as HTMLInputElement;
    teamToggle.checked = true;
    teamToggle.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="team-locations-panel"]')).not.toBeNull();

    (el.querySelector('[data-testid="btn-save-project-settings"]') as HTMLButtonElement).click();
    const saveReq = httpMock.expectOne(`${apiBaseUrl}/projects/prj-1/settings`);
    expect(saveReq.request.method).toBe('PATCH');
    expect(saveReq.request.body).toMatchObject({
      fileLimitEnabled: true,
      fileMaxSizeMb: 12,
      photoLimitEnabled: true,
      photoMaxSizeMb: 2,
      projectLocationEnabled: true,
      projectLatitude: 4.711,
      projectLongitude: -74.0721,
      teamLocationTrackingEnabled: true,
    });
    saveReq.flush(buildProject(true));

    const locReq = httpMock.expectOne(`${apiBaseUrl}/projects/prj-1/locations`);
    expect(locReq.request.method).toBe('GET');
    locReq.flush([
      {
        userId: 'tech-1',
        fullName: 'Luis Técnico',
        email: 'luis@ft.co',
        role: 'TECH',
        latitude: 4.712,
        longitude: -74.071,
        accuracy: 15,
        recordedAt: '2027-01-01T18:00:00.000Z',
      },
    ]);
    fixture.detectChanges();
    expect(el.querySelectorAll('[data-testid="team-location-row"]').length).toBe(1);
    expect(el.textContent).toContain('Luis Técnico');
  });

  it('shows non-blocking error when browser denies GPS permission', async () => {
    geoSpy.getCurrentPosition.mockRejectedValueOnce(
      new GeolocationRequestError('PERMISSION_DENIED', 'Permiso de ubicación denegado.'),
    );
    const fixture = TestBed.createComponent(ProjectSettingsSectionComponent);
    fixture.componentRef.setInput('project', buildProject(false));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const locToggle = el.querySelector('[data-testid="toggle-project-location"]') as HTMLInputElement;
    locToggle.checked = true;
    locToggle.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    (el.querySelector('[data-testid="btn-settings-detect-location"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.textContent).toContain('Permiso de ubicación denegado.');
  });
});
