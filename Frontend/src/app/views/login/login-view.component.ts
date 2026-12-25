import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthHeaderComponent } from '../../components/layout/auth-header/auth-header.component';
import { API_BASE_URL } from '../../core/config/api.config';
import { ApiRequestError, AuthSessionUser, UserRole } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';

interface LoginApiResponse {
  readonly accessToken?: unknown;
  readonly user?: {
    readonly userId?: unknown;
    readonly tenantId?: unknown;
    readonly email?: unknown;
    readonly role?: unknown;
    readonly fullName?: unknown;
  };
}

const VALID_ROLES: ReadonlySet<string> = new Set<UserRole>(['ADMIN', 'SUPERVISOR', 'TECH']);

@Component({
  selector: 'app-login-view',
  imports: [ReactiveFormsModule, RouterLink, AuthHeaderComponent],
  templateUrl: './login-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class LoginViewComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  protected readonly showPassword = signal(false);
  protected readonly submitted = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly apiErrorMessage = signal<string | null>(null);

  protected togglePasswordVisibility(): void {
    this.showPassword.update((current) => !current);
  }

  protected isControlInvalid(controlName: 'email' | 'password'): boolean {
    const control = this.loginForm.controls[controlName];
    return control.invalid && (control.touched || this.submitted());
  }

  protected onSubmit(): void {
    if (this.isSubmitting()) {
      return;
    }

    this.submitted.set(true);
    this.apiErrorMessage.set(null);
    this.loginForm.markAllAsTouched();

    if (this.loginForm.invalid) {
      this.apiErrorMessage.set('Ingresa tu usuario y contraseña para continuar.');
      return;
    }

    const raw = this.loginForm.getRawValue();
    this.isSubmitting.set(true);

    this.http
      .post<unknown>(`${this.apiBaseUrl}/auth/login`, {
        email: raw.email.trim().toLowerCase(),
        password: raw.password,
      })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (response) => {
          const parsed = this.extractLoginResult(response);
          if (!parsed) {
            this.apiErrorMessage.set('La respuesta de inicio de sesión llegó incompleta.');
            return;
          }

          this.authService.setSession(parsed.accessToken, parsed.user);
          const returnUrl = this.resolveSafeReturnUrl();
          const targetUrl =
            returnUrl ??
            this.authService.getDefaultRouteForRole(
              parsed.user?.role ?? this.authService.getCurrentUser()?.role,
            );
          void this.router.navigateByUrl(targetUrl);
        },
        error: (error: unknown) => {
          if (error instanceof ApiRequestError) {
            this.apiErrorMessage.set(error.message);
            return;
          }
          if (error instanceof Error && error.message.trim().length > 0) {
            this.apiErrorMessage.set(error.message);
            return;
          }
          this.apiErrorMessage.set('No fue posible iniciar sesión. Intenta nuevamente.');
        },
      });
  }

  private resolveSafeReturnUrl(): string | null {
    const raw = this.route.snapshot.queryParamMap.get('returnUrl')?.trim();
    if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
      return null;
    }
    return raw;
  }

  private extractLoginResult(
    raw: unknown,
  ): { accessToken: string; user?: AuthSessionUser } | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return null;
    }

    const record = raw as Record<string, unknown>;
    const payload = (
      record['success'] === true && typeof record['data'] === 'object' && record['data'] !== null
        ? record['data']
        : record
    ) as LoginApiResponse;

    if (typeof payload.accessToken !== 'string' || payload.accessToken.trim().length === 0) {
      return null;
    }

    const rawUser = payload.user;
    let user: AuthSessionUser | undefined;
    if (
      rawUser &&
      typeof rawUser.userId === 'string' &&
      typeof rawUser.tenantId === 'string' &&
      typeof rawUser.email === 'string' &&
      typeof rawUser.role === 'string' &&
      VALID_ROLES.has(rawUser.role)
    ) {
      user = {
        userId: rawUser.userId,
        tenantId: rawUser.tenantId,
        email: rawUser.email,
        role: rawUser.role as UserRole,
        fullName: typeof rawUser.fullName === 'string' ? rawUser.fullName : undefined,
      };
    }

    return {
      accessToken: payload.accessToken,
      user,
    };
  }
}
