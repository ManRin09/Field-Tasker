import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../../../core/config/api.config';
import { StoragePolicySettingsComponent } from './storage-policy-settings.component';

describe('StoragePolicySettingsComponent', () => {
  let httpMock: HttpTestingController;
  let apiBaseUrl: string;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [StoragePolicySettingsComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    apiBaseUrl = TestBed.inject(API_BASE_URL);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('disables MB input when perFileLimitEnabled is off, validates range when on, and PATCHes only limit settings', () => {
    const fixture = TestBed.createComponent(StoragePolicySettingsComponent);
    fixture.componentRef.setInput('initialSettings', {
      perFileLimitEnabled: false,
      perFileMaxSizeMb: null,
    });
    fixture.componentRef.setInput('storageUsedBytes', 1024 * 1024 * 500);
    fixture.componentRef.setInput('storageLimitBytes', 1024 * 1024 * 1024 * 10);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const maxInput = el.querySelector('[data-testid="input-per-file-max-mb"]') as HTMLInputElement;
    expect(maxInput.disabled).toBe(true);
    expect(el.querySelector('[data-testid="badge-limit-state"]')?.textContent).toContain('OFF');
    expect(el.querySelector('[data-testid="storage-available-card"]')?.textContent).toContain('9.51 GB');

    // Toggle per-file limit ON
    const limitToggle = el.querySelector('[data-testid="toggle-per-file-limit"]') as HTMLInputElement;
    limitToggle.checked = true;
    limitToggle.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(maxInput.disabled).toBe(false);

    // Invalid value rejected before HTTP call
    maxInput.value = '0';
    maxInput.dispatchEvent(new Event('input'));
    (el.querySelector('[data-testid="btn-save-storage-policy"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="storage-policy-error"]')?.textContent).toContain('1 y 10240 MB');

    // Valid integer value triggers PATCH
    maxInput.value = '25';
    maxInput.dispatchEvent(new Event('input'));
    (el.querySelector('[data-testid="btn-save-storage-policy"]') as HTMLButtonElement).click();

    const req = httpMock.expectOne(`${apiBaseUrl}/storage/settings`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({
      perFileLimitEnabled: true,
      perFileMaxSizeMb: 25,
    });

    req.flush({
      settings: req.request.body,
      usage: {
        storageUsedBytes: 1024 * 1024 * 500,
        storageLimitBytes: 1024 * 1024 * 1024 * 10,
        storageAvailableBytes: 1024 * 1024 * 1024 * 10 - 1024 * 1024 * 500,
        storageDriver: 'local',
      },
    });
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="storage-policy-feedback"]')?.textContent).toContain(
      'actualizado',
    );
    expect(el.querySelector('[data-testid="badge-limit-state"]')?.textContent).toContain('25 MB');
  });
});
