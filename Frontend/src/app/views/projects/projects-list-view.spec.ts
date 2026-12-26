import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { routes } from '../../app.routes';
import { EntitlementsService } from '../../services/entitlements.service';
import { ProjectsListViewComponent } from './projects-list-view.component';

describe('ProjectsListViewComponent (UI/layout only)', () => {
  let httpMock: HttpTestingController;
  let entitlementsService: EntitlementsService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectsListViewComponent],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    entitlementsService = TestBed.inject(EntitlementsService);
  });

  afterEach(() => {
    // Strictly UI-only: must not trigger any new HTTP requests on mount or filter interactions.
    httpMock.verify();
    entitlementsService.reset();
  });

  it('renders header, admin badge, filter tabs, 4 mock cards with unified CUADRILLA label, and dashed create card', () => {
    const fixture = TestBed.createComponent(ProjectsListViewComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Mis proyectos');
    expect(el.querySelector('#project-count')?.textContent?.trim()).toBe('4 proyectos');
    expect(el.querySelector('#project-search')).not.toBeNull();
    expect(el.querySelector('#project-search-mobile')).not.toBeNull();
    expect(el.textContent).toContain('Redes & Energía S.A.S.');
    expect(el.textContent).toContain('Plan PRO');

    const tabs = Array.from(el.querySelectorAll('.filter-tab')).map((btn) =>
      btn.textContent?.trim(),
    );
    expect(tabs).toEqual(['Todos', 'En ejecución', 'Por firmar', 'Cerrados']);

    const cards = el.querySelectorAll('.project-card');
    expect(cards.length).toBe(4);
    cards.forEach((card) => {
      expect(card.textContent).toContain('CUADRILLA');
      expect(card.textContent).toContain('AVANCE DE OBRA');
      expect(card.textContent).toContain('Última acta:');
      expect(card.classList.contains('rounded-none')).toBe(true);
    });

    expect(el.querySelector('#card-create-project')?.textContent).toContain('Crear nuevo proyecto');
  });

  it('filters cards by status tab and synchronizes desktop & mobile search via Signals', () => {
    const fixture = TestBed.createComponent(ProjectsListViewComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const porFirmarTab = el.querySelector('[data-filter="por-firmar"]') as HTMLButtonElement;
    porFirmarTab.click();
    fixture.detectChanges();

    expect(el.querySelectorAll('.project-card').length).toBe(1);
    expect(el.querySelector('#project-count')?.textContent?.trim()).toBe('1 proyecto');
    expect(el.querySelector('.project-card')?.textContent).toContain(
      'Mantenimiento Subestación Sur',
    );

    const allTab = el.querySelector('[data-filter="all"]') as HTMLButtonElement;
    allTab.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.project-card').length).toBe(4);

    const desktopSearch = el.querySelector('#project-search') as HTMLInputElement;
    const mobileSearch = el.querySelector('#project-search-mobile') as HTMLInputElement;

    desktopSearch.value = 'Medellín';
    desktopSearch.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(mobileSearch.value).toBe('Medellín');
    expect(el.querySelectorAll('.project-card').length).toBe(1);
    expect(el.querySelector('#project-count')?.textContent?.trim()).toBe('1 proyecto');

    mobileSearch.value = 'sin-coincidencias';
    mobileSearch.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(desktopSearch.value).toBe('sin-coincidencias');
    expect(el.querySelectorAll('.project-card').length).toBe(0);
    expect(el.querySelector('[data-testid="projects-empty-state"]')).not.toBeNull();
  });
});
