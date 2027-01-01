import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/config/api.config';
import type { ProjectCrewMember } from '../../../models/project-detail.model';
import { TaskBulkGridComponent } from './task-bulk-grid.component';
import { parseSpreadsheetRows } from './task-bulk-paste.util';

const USERS: readonly ProjectCrewMember[] = [
  {
    userId: 'adm-1',
    fullName: 'Ana Admin',
    email: 'ana@ft.co',
    phone: '3000000001',
    role: 'ADMIN',
    isActive: true,
  },
  {
    userId: 'sup-1',
    fullName: 'Carlos Supervisor',
    email: 'carlos@ft.co',
    phone: '3000000002',
    role: 'SUPERVISOR',
    isActive: true,
  },
  {
    userId: 'tech-1',
    fullName: 'Luis Técnico',
    email: 'luis@ft.co',
    phone: '3000000003',
    role: 'TECH',
    isActive: true,
  },
];

describe('TaskBulkGridComponent & Spreadsheet Parser', () => {
  it('parses Excel TSV with header skip, Spanish aliases, user lookup and CSV fallback', () => {
    const tsv = [
      'Título\tAsignado a\tPrioridad\tFecha límite\tPregunta\tTipo\tConfig\tObligatoria',
      'Instalar cámara 1\tLuis Técnico\tAlta\t2027-02-10\tFoto frontal\tPHOTO\t\tsi',
      'Medir voltaje\tana@ft.co\tUrgente\t2027-02-11\tVoltaje DC\tNúmero decimal\t\tsi',
      'Checklist Rack\tCarlos Supervisor\tBaja\t\tEstado\tSelección única\tÓptimo, Con fallas\tno',
      'Fecha acta\tLuis Técnico\tMedia\t2027-02-12\tFecha visita\tFecha\tauto\tsi',
    ].join('\n');

    const parsed = parseSpreadsheetRows(tsv, USERS);
    expect(parsed).toHaveLength(4);
    expect(parsed[0]).toMatchObject({
      title: 'Instalar cámara 1',
      assignedToUserId: 'tech-1',
      priority: 'HIGH',
      dueDate: '2027-02-10',
      questionType: 'PHOTO',
      required: true,
    });
    expect(parsed[1]).toMatchObject({
      title: 'Medir voltaje',
      assignedToUserId: 'adm-1',
      priority: 'URGENT',
      questionType: 'DECIMAL',
    });
    expect(parsed[2]).toMatchObject({
      title: 'Checklist Rack',
      assignedToUserId: 'sup-1',
      priority: 'LOW',
      questionType: 'SINGLE_SELECT',
      optionsText: 'Óptimo, Con fallas',
      required: false,
    });
    expect(parsed[3]).toMatchObject({
      title: 'Fecha acta',
      questionType: 'DATE',
      dateMode: 'auto',
    });

    const csv = 'Tarea CSV,Luis Técnico,Alta,2027-03-01,Foto,PHOTO,,si';
    const csvParsed = parseSpreadsheetRows(csv, USERS);
    expect(csvParsed).toHaveLength(1);
    expect(csvParsed[0].title).toBe('Tarea CSV');
    expect(csvParsed[0].assignedToUserId).toBe('tech-1');
  });

  describe('component interactions', () => {
    let httpMock: HttpTestingController;
    let apiBaseUrl: string;

    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [TaskBulkGridComponent],
        providers: [provideHttpClient(), provideHttpClientTesting()],
      }).compileComponents();

      httpMock = TestBed.inject(HttpTestingController);
      apiBaseUrl = TestBed.inject(API_BASE_URL);
    });

    afterEach(() => {
      httpMock.verify();
    });

    it('highlights invalid cells, allows add/duplicate/paste, gates submit until skip confirmed, and posts bulk payload', () => {
      const fixture = TestBed.createComponent(TaskBulkGridComponent);
      fixture.componentRef.setInput('projectId', 'prj-1');
      fixture.componentRef.setInput('assignableUsers', USERS);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      // Initial blank row is invalid -> submit disabled
      expect(el.querySelector('[data-testid="bulk-error-count"]')?.textContent).toContain('1');
      const submitBtn = el.querySelector('[data-testid="btn-bulk-submit"]') as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(true);

      // Paste 2 rows (1 valid, 1 invalid because SINGLE_SELECT has only 1 option)
      (el.querySelector('[data-testid="btn-bulk-toggle-paste"]') as HTMLButtonElement).click();
      fixture.detectChanges();

      const textarea = el.querySelector('[data-testid="bulk-paste-textarea"]') as HTMLTextAreaElement;
      textarea.value = [
        'Cámara norte\tAna Admin\tAlta\t2027-02-15\tFoto domo\tPHOTO\t\tsi',
        'Inspección sur\tLuis Técnico\tMedia\t\tEstado\tSINGLE_SELECT\tSoloUna\tsi',
      ].join('\n');
      textarea.dispatchEvent(new Event('input'));
      (el.querySelector('[data-testid="btn-bulk-apply-paste"]') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(el.querySelector('[data-testid="bulk-valid-count"]')?.textContent).toContain('1');
      expect(el.querySelector('[data-testid="bulk-error-count"]')?.textContent).toContain('1');
      expect(el.querySelector('[data-testid="bulk-row-0"]')?.getAttribute('data-valid')).toBe('true');
      expect(el.querySelector('[data-testid="bulk-row-1"]')?.getAttribute('data-valid')).toBe('false');
      expect(submitBtn.disabled).toBe(true);

      // Duplicate row 0 -> now 2 valid, 1 invalid
      (el.querySelector('[data-testid="btn-bulk-duplicate-0"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="bulk-valid-count"]')?.textContent).toContain('2');
      expect(el.querySelector('[data-testid="bulk-error-count"]')?.textContent).toContain('1');

      // Check skip invalid confirmation -> enables submit
      const skipChk = el.querySelector('[data-testid="chk-bulk-skip-invalid"]') as HTMLInputElement;
      skipChk.checked = true;
      skipChk.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(submitBtn.disabled).toBe(false);

      submitBtn.click();

      const req = httpMock.expectOne(`${apiBaseUrl}/projects/prj-1/tasks/bulk`);
      expect(req.request.method).toBe('POST');
      expect(req.request.body.skipInvalidRows).toBe(true);
      expect(req.request.body.tasks).toHaveLength(2);
      expect(req.request.body.tasks[0].assignedToUserId).toBe('adm-1');
      expect(req.request.body.tasks[0].fields[0].type).toBe('PHOTO');
      expect(typeof req.request.body.tasks[0].clientGeneratedId).toBe('string');

      req.flush({
        projectId: 'prj-1',
        total: 2,
        createdCount: 2,
        errorCount: 0,
        tasks: [],
        results: [
          { index: 0, status: 'created', taskId: 't1', clientGeneratedId: req.request.body.tasks[0].clientGeneratedId },
          { index: 1, status: 'created', taskId: 't2', clientGeneratedId: req.request.body.tasks[1].clientGeneratedId },
        ],
      });
    });
  });
});
