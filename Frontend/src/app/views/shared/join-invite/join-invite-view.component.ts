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
import { combineLatest, finalize, take } from 'rxjs';
import { AuthHeaderComponent } from '../../../components/layout/auth-header/auth-header.component';
import { FooterComponent } from '../../../components/layout/footer/footer.component';
import { ApiRequestError } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import {
  normalizeJoinCode,
  PENDING_INVITE_STORAGE_KEY,
  PendingInviteService,
} from '../../../core/services/pending-invite.service';
import { InvitePreviewResponse } from '../../../models/project-detail.model';
import { ProjectsService } from '../../../services/projects.service';

export { normalizeJoinCode, PENDING_INVITE_STORAGE_KEY };

export type JoinWizardStep = 'VALIDATE' | 'CONFIRM';

@Component({
  selector: 'app-join-invite-view',
  imports: [ReactiveFormsModule, AuthHeaderComponent, FooterComponent],
  templateUrl: './join-invite-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class JoinInviteViewComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly authService = inject(AuthService);
  private readonly pendingInvite = inject(PendingInviteService);
  private readonly projectsService = inject(ProjectsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly lookupForm = this.fb.group({
    inviteCode: ['', [Validators.required, Validators.maxLength(300)]],
  });

  protected readonly step = signal<JoinWizardStep>('VALIDATE');
  protected readonly invitePreview = signal<InvitePreviewResponse | null>(null);
  protected readonly isVerifyingCode = signal(false);
  protected readonly isSubmitting = signal(false);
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

        const urlCode = normalizeJoinCode(rawFromUrl);
        if (urlCode && urlCode !== this.lastAutoVerifiedCode) {
          this.lastAutoVerifiedCode = urlCode;
          this.lookupForm.controls.inviteCode.setValue(urlCode);
          this.authService
            .hydrateSession()
            .pipe(take(1), takeUntilDestroyed(this.destroyRef))
            .subscribe((user) => {
              if (!user) {
                this.pendingInvite.setCode(urlCode);
                void this.router.navigate(['/login'], {
                  queryParams: { invite: urlCode },
                  replaceUrl: true,
                });
                return;
              }
              this.verifyInviteCode(urlCode);
            });
        }
      });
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
    this.errorMessage.set(null);
    this.lastAutoVerifiedCode = '';
    this.pendingInvite.clear();
    this.lookupForm.controls.inviteCode.setValue('');
    void this.router.navigate(['/join'], { replaceUrl: true });
  }

  protected continueFromPreview(): void {
    const preview = this.invitePreview();
    if (!preview || this.isSubmitting()) {
      return;
    }

    this.errorMessage.set(null);
    this.authService
      .hydrateSession()
      .pipe(take(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((user) => {
        if (user) {
          this.redeemWithActiveSession(preview);
          return;
        }
        this.pendingInvite.setCode(preview.code);
        void this.router.navigate(['/login'], {
          queryParams: { invite: preview.code },
        });
      });
  }

  private redeemWithActiveSession(preview: InvitePreviewResponse): void {
    this.isSubmitting.set(true);
    this.projectsService
      .redeemInvite(preview.code)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (redeemed) => {
          this.pendingInvite.clear();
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
