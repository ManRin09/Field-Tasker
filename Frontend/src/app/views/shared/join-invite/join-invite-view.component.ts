import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { combineLatest, finalize } from 'rxjs';
import { AuthHeaderComponent } from '../../../components/layout/auth-header/auth-header.component';
import { FooterComponent } from '../../../components/layout/footer/footer.component';
import { ApiRequestError } from '../../../core/models/auth.model';
import {
  JoinProjectByInviteResponse,
  ProjectInvitePreview,
} from '../../../models/project-detail.model';
import { ProjectsService } from '../../../services/projects.service';

@Component({
  selector: 'app-join-invite-view',
  imports: [ReactiveFormsModule, RouterLink, AuthHeaderComponent, FooterComponent],
  templateUrl: './join-invite-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class JoinInviteViewComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly projectsService = inject(ProjectsService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly lookupForm = this.fb.group({
    inviteCode: ['', [Validators.required, Validators.maxLength(300)]],
  });

  protected readonly joinForm = this.fb.group({
    fullName: ['', [Validators.required, Validators.maxLength(160)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone: ['', [Validators.required, Validators.maxLength(40)]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    role: ['TECH' as 'TECH' | 'SUPERVISOR'],
  });

  protected readonly isVerifyingCode = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly invitePreview = signal<ProjectInvitePreview | null>(null);
  protected readonly joinedResult = signal<JoinProjectByInviteResponse | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  constructor() {
    combineLatest([this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, query]) => {
        const code = (
          params.get('code') ??
          query.get('code') ??
          query.get('invite') ??
          query.get('placa') ??
          ''
        ).trim();

        const roleParam = (query.get('role') ?? '').trim().toUpperCase();
        if (roleParam === 'SUPERVISOR') {
          this.joinForm.controls.role.setValue('SUPERVISOR');
        }

        if (code) {
          this.lookupForm.controls.inviteCode.setValue(code);
          this.verifyInviteCode(code);
        }
      });
  }

  protected togglePasswordVisibility(): void {
    this.showPassword.update((current) => !current);
  }

  protected onVerifyCodeSubmit(): void {
    this.lookupForm.markAllAsTouched();
    if (this.lookupForm.invalid || this.isVerifyingCode()) {
      return;
    }
    const rawCode = this.lookupForm.controls.inviteCode.value.trim();
    this.verifyInviteCode(rawCode);
  }

  protected onJoinSubmit(): void {
    const preview = this.invitePreview();
    if (!preview || this.isSubmitting()) {
      return;
    }

    this.joinForm.markAllAsTouched();
    this.errorMessage.set(null);
    if (this.joinForm.invalid) {
      this.errorMessage.set('Completa todos los campos obligatorios para unirte al proyecto.');
      return;
    }

    const raw = this.joinForm.getRawValue();
    this.isSubmitting.set(true);

    this.projectsService
      .joinByInvite({
        inviteCode: preview.qrInviteCode,
        fullName: raw.fullName.trim(),
        email: raw.email.trim().toLowerCase(),
        phone: raw.phone.trim(),
        password: raw.password,
        role: raw.role,
      })
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (response) => {
          this.joinedResult.set(response);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudo completar el registro con invitación.',
          );
        },
      });
  }

  protected resetInvite(): void {
    this.invitePreview.set(null);
    this.joinedResult.set(null);
    this.errorMessage.set(null);
  }

  private verifyInviteCode(rawCode: string): void {
    this.isVerifyingCode.set(true);
    this.errorMessage.set(null);
    this.invitePreview.set(null);
    this.joinedResult.set(null);

    this.projectsService
      .resolveInvite(rawCode)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isVerifyingCode.set(false)),
      )
      .subscribe({
        next: (preview) => {
          this.invitePreview.set(preview);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se encontró un proyecto activo para el código o placa ingresada.',
          );
        },
      });
  }
}
