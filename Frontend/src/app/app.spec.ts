import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { HomeViewComponent } from './views/home/home-view.component';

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

  it('should render all Home sections with exact OT-4092 card, 85% banner, and 5 benefits', () => {
    const fixture = TestBed.createComponent(HomeViewComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.querySelector('h1')?.textContent).toContain(
      'Cierre obras el mismo día y cobre sin perseguir fotos por WhatsApp.',
    );
    expect(compiled.textContent).toContain('OT-4092');
    expect(compiled.textContent).toContain('Ing. Carlos Mendoza');
    expect(compiled.textContent).toContain('85%');

    const benefitItems = compiled.querySelectorAll('#beneficios h3');
    expect(benefitItems.length).toBe(5);
    expect(compiled.querySelector('#acceso')?.textContent).toContain(
      'Ordene sus obras hoy mismo y agilice sus cobros.',
    );

    const planesLinks = compiled.querySelectorAll('a[href="/planes"]');
    expect(planesLinks.length).toBe(5);
    expect(compiled.querySelector('a[href="#beneficios"]')).not.toBeNull();
    expect(compiled.querySelector('a[href="#acceso"]')).not.toBeNull();
  });
});
