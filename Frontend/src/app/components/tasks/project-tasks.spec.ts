import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../core/config/api.config';
import { ProjectCrewMember, ProjectTaskItem } from '../../models/project-detail.model';
import { ProjectTasksSectionComponent } from './project-tasks-section/project-tasks-section.component';

const SAMPLE_USERS: readonly ProjectCrewMember[] = [
  {
    userId: 'adm-1',
    fullName: 'Ana Admin',
    email: 'admin@ft.co',
    phone: '3000000001',
    role: 'ADMIN',
    isActive: true,
  },
  {
    userId: 'tech-1',
    fullName: 'Luis Técnico',
    email: 'luis@ft.co',
    phone: '3000000002',
    role: 'TECH',
    isActive: true,
  },
];

const SAMPLE_TASK: ProjectTaskItem = {
  id: 'task-1',
  projectId: 'prj-1',
  title: 'Revisión cámara norte',
  description: 'Verificar enfoque y voltaje',
  status: 'PENDING',
  priority: 'HIGH',
  dueDate: '2027-02-10',
  assignedToUserId: 'tech-1',
  assignedToName: 'Luis Técnico',
  assignedToRole: 'TECH',
  submissionsCount: 0,
  updatedAt: '2027-01-01T12:00:00.000Z',
  fields: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      label: 'Fecha de registro',
      description: '',
      required: true,
      order: 0,
      type: 'DATE',
      config: { dateMode: 'auto' },
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      label: 'Unidades revisadas',
      description: '',
      required: true,
      order: 1,
      type: 'INTEGER',
      config: {},
    },
    {
      id: '33333333-3333-4333-8333-333333333333',
      label: 'Foto de evidencia',
      description: '',
      required: true,
      order: 2,
      type: 'PHOTO',
      config: { multiple: false, maxFiles: 1 },
    },
    {
      id: '44444444-4444-4444-8444-444444444444',
      label: 'Documento adicional',
      description: '',
      required: false,
      order: 3,
      type: 'FILE',
      config: { multiple: false, maxFiles: 1 },
    },
  ],
};

describe('ProjectTasksSectionComponent (CRUD, Builder & Dynamic Evidence Form)', () => {
  let httpMock: HttpTestingController;
  let apiBaseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectTasksSectionComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('hides + Nueva tarea/edit/delete for TECH and shows assignee circular avatar', () => {
    const fixture = TestBed.createComponent(ProjectTasksSectionComponent);
    fixture.componentRef.setInput('projectId', 'prj-1');
    fixture.componentRef.setInput('initialTasks', [SAMPLE_TASK]);
    fixture.componentRef.setInput('assignableUsers', SAMPLE_USERS);
    fixture.componentRef.setInput('currentUserId', 'tech-1');
    fixture.componentRef.setInput('currentRole', 'TECH');
    fixture.componentRef.setInput('canManageTasks', false);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="btn-new-task"]')).toBeNull();
    expect(el.querySelector('[data-testid="btn-edit-task"]')).toBeNull();
    expect(el.querySelector('[data-testid="btn-delete-task"]')).toBeNull();
    expect(el.querySelector('[data-testid="task-assignee"]')?.textContent).toContain('Luis Técnico');
    expect(el.querySelector('[data-testid="task-assignee"]')?.textContent).toContain('LT');
  });

  it('opens form builder for SUPERVISOR, adds/reorders fields and posts task with clientGeneratedId', () => {
    const fixture = TestBed.createComponent(ProjectTasksSectionComponent);
    fixture.componentRef.setInput('projectId', 'prj-1');
    fixture.componentRef.setInput('initialTasks', []);
    fixture.componentRef.setInput('assignableUsers', SAMPLE_USERS);
    fixture.componentRef.setInput('currentUserId', 'sup-1');
    fixture.componentRef.setInput('currentRole', 'SUPERVISOR');
    fixture.componentRef.setInput('canManageTasks', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="btn-new-task"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    const titleInput = el.querySelector('[data-testid="tb-title"]') as HTMLInputElement;
    titleInput.value = 'Nueva tarea con formulario';
    titleInput.dispatchEvent(new Event('input'));

    const assigneeSelect = el.querySelector('[data-testid="tb-assignee"]') as HTMLSelectElement;
    assigneeSelect.value = 'adm-1';
    assigneeSelect.dispatchEvent(new Event('change'));

    // Add 2 fields and reorder
    const addFieldBtn = el.querySelector('[data-testid="btn-add-form-field"]') as HTMLButtonElement;
    addFieldBtn.click();
    addFieldBtn.click();
    fixture.detectChanges();

    const label0 = el.querySelector('[data-testid="field-label-0"]') as HTMLInputElement;
    label0.value = 'Fecha visita';
    label0.dispatchEvent(new Event('input'));

    const type0 = el.querySelector('[data-testid="field-type-0"]') as HTMLSelectElement;
    type0.value = 'DATE';
    type0.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const autoRadio = el.querySelector('[data-testid="date-mode-auto-0"]') as HTMLInputElement;
    autoRadio.checked = true;
    autoRadio.dispatchEvent(new Event('change'));

    const label1 = el.querySelector('[data-testid="field-label-1"]') as HTMLInputElement;
    label1.value = 'Observación';
    label1.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Move second field up
    (el.querySelector('[data-testid="btn-field-up-1"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    (el.querySelector('[data-testid="btn-save-task"]') as HTMLButtonElement).click();

    const req = httpMock.expectOne(`${apiBaseUrl}/projects/prj-1/tasks`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body.title).toBe('Nueva tarea con formulario');
    expect(req.request.body.assignedToUserId).toBe('adm-1');
    expect(typeof req.request.body.clientGeneratedId).toBe('string');
    expect(req.request.body.fields).toHaveLength(2);
    expect(req.request.body.fields[0].label).toBe('Observación');
    expect(req.request.body.fields[1].label).toBe('Fecha visita');
    expect(req.request.body.fields[1].config).toEqual({ dateMode: 'auto' });

    req.flush({
      ...SAMPLE_TASK,
      id: 'task-created',
      title: 'Nueva tarea con formulario',
    });
    fixture.detectChanges();
  });

  it('renders auto DATE badge, rejects decimal in INTEGER, rejects .gif in PHOTO and accepts arbitrary FILE', () => {
    const fixture = TestBed.createComponent(ProjectTasksSectionComponent);
    fixture.componentRef.setInput('projectId', 'prj-1');
    fixture.componentRef.setInput('initialTasks', [SAMPLE_TASK]);
    fixture.componentRef.setInput('assignableUsers', SAMPLE_USERS);
    fixture.componentRef.setInput('currentUserId', 'tech-1');
    fixture.componentRef.setInput('currentRole', 'TECH');
    fixture.componentRef.setInput('canManageTasks', false);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="btn-task-evidence-form"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    httpMock.expectOne(`${apiBaseUrl}/tasks/task-1`).flush({
      ...SAMPLE_TASK,
      projectCode: 'PRJ-1',
      projectName: 'Obra Demo',
      submissionsCount: 0,
    });
    httpMock.expectOne(`${apiBaseUrl}/tasks/task-1/submissions`).flush([]);
    fixture.detectChanges();

    // Auto date badge shown & input disabled
    expect(el.querySelector('[data-testid="auto-date-badge"]')?.textContent).toContain(
      'Fecha capturada automáticamente',
    );
    const dateInput = el.querySelector(
      '[data-testid="input-date-11111111-1111-4111-8111-111111111111"]',
    ) as HTMLInputElement;
    expect(dateInput.disabled).toBe(true);
    expect(dateInput.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // INTEGER rejects decimal
    const intInput = el.querySelector(
      '[data-testid="input-integer-22222222-2222-4222-8222-222222222222"]',
    ) as HTMLInputElement;
    intInput.value = '12.5';
    intInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="field-error-22222222-2222-4222-8222-222222222222"]')?.textContent,
    ).toContain('enteros');

    // PHOTO accept attribute + rejects .gif
    const photoInput = el.querySelector(
      '[data-testid="input-photo-33333333-3333-4333-8333-333333333333"]',
    ) as HTMLInputElement;
    expect(photoInput.getAttribute('accept')).toBe('.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp');
    const gifFile = new File(['gifdata'], 'bad.gif', { type: 'image/gif' });
    Object.defineProperty(photoInput, 'files', { value: [gifFile], configurable: true });
    photoInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="field-error-33333333-3333-4333-8333-333333333333"]')?.textContent,
    ).toContain('Formato no permitido');

    // FILE accepts arbitrary file (e.g., .zip)
    const fileInput = el.querySelector(
      '[data-testid="input-file-44444444-4444-4444-8444-444444444444"]',
    ) as HTMLInputElement;
    expect(fileInput.getAttribute('accept')).toBeNull();
    const zipFile = new File(['zipbytes'], 'anexo.zip', { type: 'application/zip' });
    Object.defineProperty(fileInput, 'files', { value: [zipFile], configurable: true });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(el.textContent).toContain('anexo.zip');
  });

  it('hides MB cap hint when perFileLimitEnabled is false and enforces it when true', () => {
    const fixture = TestBed.createComponent(ProjectTasksSectionComponent);
    fixture.componentRef.setInput('projectId', 'prj-1');
    fixture.componentRef.setInput('initialTasks', [SAMPLE_TASK]);
    fixture.componentRef.setInput('assignableUsers', SAMPLE_USERS);
    fixture.componentRef.setInput('currentUserId', 'tech-1');
    fixture.componentRef.setInput('currentRole', 'TECH');
    fixture.componentRef.setInput('canManageTasks', false);
    fixture.componentRef.setInput('storagePolicy', {
      perFileLimitEnabled: false,
      perFileMaxSizeMb: 2,
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="btn-task-evidence-form"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    httpMock.expectOne(`${apiBaseUrl}/tasks/task-1`).flush({
      ...SAMPLE_TASK,
      projectCode: 'PRJ-1',
      projectName: 'Obra Demo',
      submissionsCount: 0,
    });
    httpMock.expectOne(`${apiBaseUrl}/tasks/task-1/submissions`).flush([]);
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="photo-format-hint"]')?.textContent).not.toContain('MB');

    // Now enable perFileLimitEnabled with 1 MB limit
    fixture.componentRef.setInput('storagePolicy', {
      perFileLimitEnabled: true,
      perFileMaxSizeMb: 1,
    });
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="photo-format-hint"]')?.textContent).toContain('1 MB');

    const fileInput = el.querySelector(
      '[data-testid="input-file-44444444-4444-4444-8444-444444444444"]',
    ) as HTMLInputElement;
    const oversized = new File([new Uint8Array(2 * 1024 * 1024)], 'grande.bin', {
      type: 'application/octet-stream',
    });
    Object.defineProperty(fileInput, 'files', { value: [oversized], configurable: true });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(
      el.querySelector('[data-testid="field-error-44444444-4444-4444-8444-444444444444"]')?.textContent,
    ).toContain('1 MB');
  });

  it('applies separate PHOTO and FILE limits from projectSettings', () => {
    const fixture = TestBed.createComponent(ProjectTasksSectionComponent);
    fixture.componentRef.setInput('projectId', 'prj-1');
    fixture.componentRef.setInput('initialTasks', [SAMPLE_TASK]);
    fixture.componentRef.setInput('assignableUsers', SAMPLE_USERS);
    fixture.componentRef.setInput('currentUserId', 'tech-1');
    fixture.componentRef.setInput('currentRole', 'TECH');
    fixture.componentRef.setInput('canManageTasks', false);
    fixture.componentRef.setInput('projectSettings', {
      fileLimitEnabled: true,
      fileMaxSizeMb: 10,
      photoLimitEnabled: true,
      photoMaxSizeMb: 1,
      projectLocationEnabled: false,
      projectLatitude: null,
      projectLongitude: null,
      projectAddress: '',
      teamLocationTrackingEnabled: false,
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="btn-task-evidence-form"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    httpMock.expectOne(`${apiBaseUrl}/tasks/task-1`).flush({
      ...SAMPLE_TASK,
      projectCode: 'PRJ-1',
      projectName: 'Obra Demo',
      submissionsCount: 0,
    });
    httpMock.expectOne(`${apiBaseUrl}/tasks/task-1/submissions`).flush([]);
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="photo-format-hint"]')?.textContent).toContain('1 MB');
    expect(el.querySelector('[data-testid="file-format-hint"]')?.textContent).toContain('10 MB');

    const photoInput = el.querySelector(
      '[data-testid="input-photo-33333333-3333-4333-8333-333333333333"]',
    ) as HTMLInputElement;
    const bigPhoto = new File([new Uint8Array(2 * 1024 * 1024)], 'camara.jpg', {
      type: 'image/jpeg',
    });
    Object.defineProperty(photoInput, 'files', { value: [bigPhoto], configurable: true });
    photoInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="field-error-33333333-3333-4333-8333-333333333333"]')?.textContent,
    ).toContain('1 MB');

    const fileInput = el.querySelector(
      '[data-testid="input-file-44444444-4444-4444-8444-444444444444"]',
    ) as HTMLInputElement;
    const okPdf = new File([new Uint8Array(2 * 1024 * 1024)], 'plano.pdf', {
      type: 'application/pdf',
    });
    Object.defineProperty(fileInput, 'files', { value: [okPdf], configurable: true });
    fileInput.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(
      el.querySelector('[data-testid="field-error-44444444-4444-4444-8444-444444444444"]'),
    ).toBeNull();
  });
});
