import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, map, of, switchMap, throwError } from 'rxjs';
import { AuthHeaderComponent } from '../../components/layout/auth-header/auth-header.component';
import { API_BASE_URL } from '../../core/config/api.config';
import {
  ApiRequestError,
  AuthSessionUser,
  normalizeUserRole,
} from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import {
  normalizeJoinCode,
  PendingInviteService,
} from '../../core/services/pending-invite.service';
import { InvitePreviewResponse } from '../../models/project-detail.model';
import { ProjectsService } from '../../services/projects.service';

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
  private readonly pendingInvite = inject(PendingInviteService);
  private readonly projectsService = inject(ProjectsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  protected readonly showPassword = signal(false);
  protected readonly submitted = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly apiErrorMessage = signal<string | null>(null);

  protected readonly pendingInviteCode = signal('');
  protected readonly invitePreview = signal<InvitePreviewResponse | null>(null);
  protected readonly isLoadingInvite = signal(false);
  protected readonly invitePreviewError = signal<string | null>(null);

  protected readonly hasPendingInvite = computed(() => this.pendingInviteCode().length > 0);
  protected readonly headerCtaLabel = computed(() =>
    this.hasPendingInvite() ? 'Crear cuenta gratis' : 'Crear cuenta',
  );
  protected readonly headerCtaRoute = computed(() =>
    this.hasPendingInvite() ? '/registro' : '/planes',
  );
  protected readonly headerCtaQueryParams = computed(() =>
    this.hasPendingInvite() ? { invite: this.pendingInviteCode() } : null,
  );
  protected readonly inviteRoleLabel = computed(() =>
    this.invitePreview()?.roleAssigned === 'SUPERVISOR'
      ? 'Supervisor invitado'
      : 'Técnico en campo',
  );

  private lastPreviewedCode = '';

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const fromQuery = normalizeJoinCode(
        params.get('invite') ?? params.get('code') ?? params.get('placa'),
      );
      if (fromQuery) {
        this.pendingInvite.setCode(fromQuery);
      }

      const resolved = fromQuery || this.pendingInvite.getCode();
      if (!resolved) {
        this.pendingInviteCode.set('');
        this.invitePreview.set(null);
        this.invitePreviewError.set(null);
        this.lastPreviewedCode = '';
        return;
      }

      this.pendingInviteCode.set(resolved);
      if (resolved !== this.lastPreviewedCode) {
        this.lastPreviewedCode = resolved;
        this.loadInvitePreview(resolved);
      }
    });
  }

  protected togglePasswordVisibility(): void {
    this.showPassword.update((current) => !current);
  }

  protected isControlInvalid(controlName: 'email' | 'password'): boolean {
    const control = this.loginForm.controls[controlName];
    return control.invalid && (control.touched || this.submitted());
  }

  protected clearPendingInvite(): void {
    this.pendingInvite.clear();
    this.pendingInviteCode.set('');
    this.invitePreview.set(null);
    this.invitePreviewError.set(null);
    this.lastPreviewedCode = '';
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { invite: null, code: null, placa: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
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
      .post<unknown>(
        `${this.apiBaseUrl}/auth/login`,
        {
          email: raw.email.trim().toLowerCase(),
          password: raw.password,
        },
        { withCredentials: true },
      )
      .pipe(
        switchMap((response) => {
          const session = this.extractLoginSession(response);
          if (!session) {
            return throwError(() => new Error('La respuesta de inicio de sesión llegó incompleta.'));
          }

          this.authService.setSession(session.user, session.accessToken);
          const activeInviteCode = this.pendingInviteCode() || this.pendingInvite.getCode();
          if (!activeInviteCode) {
            return of({ session, redeemed: null, inviteCode: '' });
          }

          return this.projectsService.redeemInvite(activeInviteCode).pipe(
            map((redeemed) => ({ session, redeemed, inviteCode: activeInviteCode })),
          );
        }),
        finalize(() => this.isSubmitting.set(false)),
      )
      .subscribe({
        next: ({ session, redeemed, inviteCode }) => {
          if (redeemed) {
            this.pendingInvite.clear();
            if (redeemed.membershipStatus === 'APPROVED') {
              void this.router.navigate(['/projects', redeemed.projectId]);
              return;
            }
            const preview = this.invitePreview();
            void this.router.navigate(['/join/espera'], {
              queryParams: { code: inviteCode },
              state: {
                companyName: redeemed.companyName ?? preview?.companyName,
                projectName: redeemed.projectName ?? preview?.projectName,
                plate: redeemed.plate ?? preview?.plate,
                status: redeemed.membershipStatus,
                role: redeemed.roleAssigned,
              },
            });
            return;
          }

          const returnUrl = this.resolveSafeReturnUrl();
          const targetUrl =
            returnUrl ?? this.authService.getDefaultRouteForRole(session.user.role);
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

  private loadInvitePreview(code: string): void {
    this.isLoadingInvite.set(true);
    this.invitePreviewError.set(null);
    this.invitePreview.set(null);

    this.projectsService
      .previewInvite(code)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoadingInvite.set(false)),
      )
      .subscribe({
        next: (preview) => {
          const cleanCode = normalizeJoinCode(preview.code) || code;
          this.lastPreviewedCode = cleanCode;
          this.pendingInviteCode.set(cleanCode);
          this.pendingInvite.setCode(cleanCode);
          this.invitePreview.set({ ...preview, code: cleanCode });
        },
        error: (error: unknown) => {
          this.invitePreviewError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudo validar la invitación asociada.',
          );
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

  private extractLoginSession(
    raw: unknown,
  ): { readonly user: AuthSessionUser; readonly accessToken: string | null } | null {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      return null;
    }

    const record = raw as Record<string, unknown>;
    const payload = (
      record['success'] === true && typeof record['data'] === 'object' && record['data'] !== null
        ? record['data']
        : record
    ) as LoginApiResponse;

    const rawUser = payload.user;
    const role = normalizeUserRole(rawUser?.role);
    if (
      !rawUser ||
      typeof rawUser.userId !== 'string' ||
      typeof rawUser.tenantId !== 'string' ||
      typeof rawUser.email !== 'string' ||
      role === null
    ) {
      return null;
    }

    const accessToken =
      typeof payload.accessToken === 'string' && payload.accessToken.trim().length > 0
        ? payload.accessToken.trim()
        : null;

    return {
      user: {
        userId: rawUser.userId,
        tenantId: rawUser.tenantId,
        email: rawUser.email,
        role,
        fullName: typeof rawUser.fullName === 'string' ? rawUser.fullName : undefined,
      },
      accessToken,
    };
  }
}
