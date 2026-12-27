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
import { ActivatedRoute, Router } from '@angular/router';
import { combineLatest, finalize, switchMap } from 'rxjs';
import { AuthHeaderComponent } from '../../../components/layout/auth-header/auth-header.component';
import { FooterComponent } from '../../../components/layout/footer/footer.component';
import { API_BASE_URL } from '../../../core/config/api.config';
import {
  ApiRequestError,
  AuthSessionUser,
  normalizeUserRole,
} from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import { InvitePreviewResponse } from '../../../models/project-detail.model';
import { ProjectsService } from '../../../services/projects.service';

export const PENDING_INVITE_STORAGE_KEY = 'ft_pending_invite_code';

export type JoinWizardStep = 'VALIDATE' | 'CONFIRM' | 'AUTH';
export type JoinAuthMode = 'LOGIN' | 'REGISTER';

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

export function normalizeJoinCode(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return '';
  }

  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/')) {
    try {
      const parsed = new URL(
        trimmed.startsWith('http')
          ? trimmed
          : `https://local.invalid${trimmed.startsWith('/') ? '' : '/'}${trimmed}`,
      );
      const queryCode =
        parsed.searchParams.get('code') ??
        parsed.searchParams.get('invite') ??
        parsed.searchParams.get('placa');
      if (queryCode?.trim()) {
        candidate = queryCode.trim();
      } else {
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (segments.length > 0) {
          candidate = decodeURIComponent(segments[segments.length - 1]).trim();
        }
      }
    } catch {
      // Fall back to trimmed input
    }
  }

  return candidate.replace(/[-\s]+/g, '').toUpperCase();
}

function savePendingCode(code: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (code) {
        sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, code);
      } else {
        sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore restricted storage environments
  }
}

function readPendingCode(): string {
  try {
    if (typeof sessionStorage !== 'undefined') {
      return normalizeJoinCode(sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY));
    }
  } catch {
    // Ignore restricted storage environments
  }
  return '';
}

@Component({
  selector: 'app-join-invite-view',
  imports: [ReactiveFormsModule, AuthHeaderComponent, FooterComponent],
  templateUrl: './join-invite-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class JoinInviteViewComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL).replace(/\/+$/, '');
  private readonly authService = inject(AuthService);
  private readonly projectsService = inject(ProjectsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly lookupForm = this.fb.group({
    inviteCode: ['', [Validators.required, Validators.maxLength(300)]],
  });

  protected readonly loginForm = this.fb.group({
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    password: ['', [Validators.required, Validators.maxLength(128)]],
  });

  protected readonly registerForm = this.fb.group({
    fullName: ['', [Validators.required, Validators.maxLength(160)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone: ['', [Validators.required, Validators.maxLength(40)]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
  });

  protected readonly step = signal<JoinWizardStep>('VALIDATE');
  protected readonly authMode = signal<JoinAuthMode>('LOGIN');
  protected readonly invitePreview = signal<InvitePreviewResponse | null>(null);
  protected readonly isVerifyingCode = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly showLoginPassword = signal(false);
  protected readonly showRegisterPassword = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly companyInitials = computed(() => {
    const name = this.invitePreview()?.companyName ?? '';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      return 'FT';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  });

  protected readonly roleLabel = computed(() => {
    return this.invitePreview()?.roleAssigned === 'SUPERVISOR'
      ? 'Supervisor invitado'
      : 'Técnico en campo';
  });

  private lastAutoVerifiedCode = '';

  constructor() {
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, query]) => {
        const rawFromUrl = (
          params.get('code') ??
          query.get('code') ??
          query.get('invite') ??
          query.get('placa') ??
          ''
        ).trim();

        const resolvedCode = normalizeJoinCode(rawFromUrl) || readPendingCode();
        if (resolvedCode && resolvedCode !== this.lastAutoVerifiedCode) {
          this.lastAutoVerifiedCode = resolvedCode;
          this.lookupForm.controls.inviteCode.setValue(resolvedCode);
          this.verifyInviteCode(resolvedCode);
        }
      });
  }

  protected toggleLoginPasswordVisibility(): void {
    this.showLoginPassword.update((current) => !current);
  }

  protected toggleRegisterPasswordVisibility(): void {
    this.showRegisterPassword.update((current) => !current);
  }

  protected setAuthMode(mode: JoinAuthMode): void {
    this.authMode.set(mode);
    this.errorMessage.set(null);
  }

  protected onVerifyCodeSubmit(): void {
    this.lookupForm.markAllAsTouched();
    this.errorMessage.set(null);

    const normalized = normalizeJoinCode(this.lookupForm.controls.inviteCode.value);
    if (!normalized) {
      this.errorMessage.set('Ingresa un código QR, placa de 6 dígitos o enlace válido.');
      return;
    }

    this.lookupForm.controls.inviteCode.setValue(normalized);
    this.verifyInviteCode(normalized);
  }

  protected resetInvite(): void {
    this.invitePreview.set(null);
    this.step.set('VALIDATE');
    this.authMode.set('LOGIN');
    this.errorMessage.set(null);
    this.lastAutoVerifiedCode = '';
    savePendingCode('');
    this.lookupForm.controls.inviteCode.setValue('');
    void this.router.navigate(['/join'], { replaceUrl: true });
  }

  protected continueFromPreview(): void {
    const preview = this.invitePreview();
    if (!preview || this.isSubmitting()) {
      return;
    }

    this.errorMessage.set(null);
    savePendingCode(preview.code);

    if (this.authService.isSessionActive()) {
      this.redeemWithActiveSession(preview);
      return;
    }

    this.authMode.set('LOGIN');
    this.step.set('AUTH');
  }

  protected onLoginSubmit(): void {
    const preview = this.invitePreview();
    if (!preview || this.isSubmitting()) {
      return;
    }

    this.loginForm.markAllAsTouched();
    this.errorMessage.set(null);
    if (this.loginForm.invalid) {
      this.errorMessage.set('Ingresa tu correo y contraseña para continuar.');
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
            throw new Error('La respuesta de inicio de sesión llegó incompleta.');
          }
          this.authService.setSession(session.user, session.accessToken);
          return this.projectsService.redeemInvite(preview.code);
        }),
        finalize(() => this.isSubmitting.set(false)),
      )
      .subscribe({
        next: (redeemed) => {
          savePendingCode(preview.code);
          if (redeemed.membershipStatus === 'APPROVED') {
            void this.router.navigate(['/projects', redeemed.projectId]);
            return;
          }
          void this.router.navigate(['/join/espera'], {
            queryParams: { code: preview.code },
            state: {
              companyName: redeemed.companyName ?? preview.companyName,
              projectName: redeemed.projectName ?? preview.projectName,
              plate: redeemed.plate ?? preview.plate,
              status: redeemed.membershipStatus,
              role: redeemed.roleAssigned,
            },
          });
        },
        error: (error: unknown) => {
          this.errorMessage.set(this.extractErrorMessage(error, 'No se pudo iniciar sesión y vincular la invitación.'));
        },
      });
  }

  protected onRegisterSubmit(): void {
    const preview = this.invitePreview();
    if (!preview || this.isSubmitting()) {
      return;
    }

    this.registerForm.markAllAsTouched();
    this.errorMessage.set(null);
    if (this.registerForm.invalid) {
      this.errorMessage.set('Completa todos los campos obligatorios (contraseña mín. 8 caracteres).');
      return;
    }

    const raw = this.registerForm.getRawValue();
    this.isSubmitting.set(true);

    this.projectsService
      .joinByInvite({
        inviteCode: preview.code,
        fullName: raw.fullName.trim(),
        email: raw.email.trim().toLowerCase(),
        phone: raw.phone.trim(),
        password: raw.password,
      })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (response) => {
          this.authService.setSession(
            {
              userId: response.userId,
              tenantId: response.tenantId,
              email: response.email,
              role: response.role,
              fullName: raw.fullName.trim(),
            },
            response.accessToken ?? null,
          );
          savePendingCode(preview.code);

          if (response.membershipStatus === 'APPROVED') {
            void this.router.navigate(['/projects', response.projectId]);
            return;
          }

          void this.router.navigate(['/join/espera'], {
            queryParams: { code: preview.code },
            state: {
              companyName: response.companyName,
              projectName: response.projectName,
              plate: response.plate ?? preview.plate,
              status: response.membershipStatus ?? 'PENDING',
              role: response.role,
            },
          });
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            this.extractErrorMessage(
              error,
              'No se pudo crear tu cuenta con la invitación indicada.',
            ),
          );
        },
      });
  }

  private redeemWithActiveSession(preview: InvitePreviewResponse): void {
    this.isSubmitting.set(true);
    this.projectsService
      .redeemInvite(preview.code)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (redeemed) => {
          if (redeemed.membershipStatus === 'APPROVED') {
            void this.router.navigate(['/projects', redeemed.projectId]);
            return;
          }
          void this.router.navigate(['/join/espera'], {
            queryParams: { code: preview.code },
            state: {
              companyName: redeemed.companyName ?? preview.companyName,
              projectName: redeemed.projectName ?? preview.projectName,
              plate: redeemed.plate ?? preview.plate,
              status: redeemed.membershipStatus,
              role: redeemed.roleAssigned,
            },
          });
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            this.extractErrorMessage(
              error,
              'No fue posible enviar la solicitud de unión al proyecto.',
            ),
          );
        },
      });
  }

  private verifyInviteCode(normalizedCode: string): void {
    this.isVerifyingCode.set(true);
    this.errorMessage.set(null);
    this.invitePreview.set(null);
    this.step.set('VALIDATE');

    this.projectsService
      .previewInvite(normalizedCode)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isVerifyingCode.set(false)),
      )
      .subscribe({
        next: (preview) => {
          const cleanCode = normalizeJoinCode(preview.code) || normalizedCode;
          savePendingCode(cleanCode);
          this.invitePreview.set({ ...preview, code: cleanCode });
          this.step.set('CONFIRM');
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            this.extractErrorMessage(
              error,
              'No se encontró una invitación activa para el código o placa ingresada.',
            ),
          );
        },
      });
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

  private extractErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof ApiRequestError) {
      return error.message;
    }
    if (error instanceof Error && error.message.trim().length > 0) {
      return error.message;
    }
    return fallback;
  }
}
