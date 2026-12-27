import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthHeaderComponent } from '../../components/layout/auth-header/auth-header.component';
import { ApiRequestError } from '../../core/models/auth.model';
import {
  CheckoutPlanCode,
  CreateCheckoutIntentRequest,
  normalizePlanCode,
} from '../../models/billing-checkout.model';
import { JoinProjectByInviteResponse } from '../../models/project-detail.model';
import { PasswordStrengthState, RegisterAccountPayload } from '../../models/register-account.model';
import { BillingService } from '../../services/billing.service';
import { ProjectsService } from '../../services/projects.service';

const PLAN_DISPLAY_INFO: Readonly<
  Record<CheckoutPlanCode, { readonly label: string; readonly monthlyPrice: string }>
> = {
  BASIC: { label: 'Básico', monthlyPrice: '$20/mes' },
  PRO: { label: 'Pro', monthlyPrice: '$60/mes' },
  PRO_PLUS: { label: 'Pro Plus', monthlyPrice: '$120/mes' },
};

function isTechRoleParam(raw: string | null | undefined): boolean {
  const normalized = (raw ?? '').trim().toLowerCase();
  return normalized === 'tech' || normalized === 'technician' || normalized === 'tecnico';
}

function passwordsMatchValidator(control: AbstractControl): ValidationErrors | null {
  if (control.get('registerAsTechnician')?.value) {
    return null;
  }
  const password = control.get('password')?.value as string | undefined;
  const confirmPassword = control.get('confirmPassword')?.value as string | undefined;
  if (!confirmPassword || password === confirmPassword) {
    return null;
  }
  return { passwordMismatch: true };
}

function evaluatePasswordStrength(password: string): PasswordStrengthState {
  if (!password) {
    return {
      level: 'empty',
      activeBars: 0,
      label: 'Seguridad: sin ingresar',
    };
  }

  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score++;

  if (score <= 1) {
    return {
      level: 'basic',
      activeBars: 1,
      label: 'Seguridad: básica',
    };
  }

  if (score === 2) {
    return {
      level: 'medium',
      activeBars: 2,
      label: 'Seguridad: media',
    };
  }

  return {
    level: 'high',
    activeBars: 3,
    label: 'Seguridad: alta',
  };
}

@Component({
  selector: 'app-register-view',
  imports: [ReactiveFormsModule, RouterLink, AuthHeaderComponent],
  templateUrl: './register-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class RegisterViewComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly billingService = inject(BillingService);
  private readonly projectsService = inject(ProjectsService);

  private readonly initialRoleIsTech = isTechRoleParam(
    this.route.snapshot.queryParamMap.get('role'),
  );
  private readonly initialPlanParam = this.route.snapshot.queryParamMap.get('plan');

  private readonly selectedPlanCode = signal(normalizePlanCode(this.initialPlanParam));
  protected readonly isTechOnlyRoute = signal(this.initialRoleIsTech);
  protected readonly hasExplicitPlanParam = signal(
    !this.initialRoleIsTech && Boolean(this.initialPlanParam?.trim()),
  );
  protected readonly selectedPlanInfo = computed(() => PLAN_DISPLAY_INFO[this.selectedPlanCode()]);

  protected readonly registerForm = this.fb.group(
    {
      companyName: ['', [Validators.required]],
      adminName: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      phone: ['', [Validators.required]],
      location: [''],
      inviteCode: [''],
      password: ['', [Validators.required, Validators.minLength(8)]],
      confirmPassword: ['', [Validators.required, Validators.minLength(8)]],
      registerAsTechnician: [this.initialRoleIsTech],
      acceptTerms: [false, [Validators.requiredTrue]],
    },
    { validators: passwordsMatchValidator },
  );

  protected readonly isTechnician = toSignal(
    this.registerForm.controls.registerAsTechnician.valueChanges,
    { initialValue: this.initialRoleIsTech },
  );

  private readonly passwordValue = toSignal(this.registerForm.controls.password.valueChanges, {
    initialValue: '',
  });

  protected readonly passwordStrength = computed(() =>
    evaluatePasswordStrength(this.passwordValue()),
  );

  protected readonly showPassword = signal(false);
  protected readonly showConfirmPassword = signal(false);
  protected readonly submitted = signal(false);
  protected readonly isSubmitting = signal(false);
  protected readonly apiErrorMessage = signal<string | null>(null);
  protected readonly apiErrorDetails = signal<readonly string[]>([]);
  protected readonly submittedPayload = signal<RegisterAccountPayload | null>(null);
  protected readonly joinedTechResult = signal<{
    readonly fullName: string;
    readonly response: JoinProjectByInviteResponse;
  } | null>(null);

  protected readonly strengthBars = [1, 2, 3] as const;

  constructor() {
    this.syncRoleValidators(this.initialRoleIsTech);

    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const roleIsTech = isTechRoleParam(params.get('role'));
      const rawPlan = params.get('plan');

      if (roleIsTech) {
        this.isTechOnlyRoute.set(true);
        this.hasExplicitPlanParam.set(false);
        this.registerForm.controls.registerAsTechnician.setValue(true, { emitEvent: true });
        this.syncRoleValidators(true);
      } else if (rawPlan?.trim()) {
        this.isTechOnlyRoute.set(false);
        this.hasExplicitPlanParam.set(true);
        this.selectedPlanCode.set(normalizePlanCode(rawPlan));
        this.registerForm.controls.registerAsTechnician.setValue(false, { emitEvent: true });
        this.syncRoleValidators(false);
      } else {
        this.isTechOnlyRoute.set(false);
        this.hasExplicitPlanParam.set(false);
      }
    });

    this.registerForm.controls.registerAsTechnician.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((isTech) => this.syncRoleValidators(isTech));
  }

  protected togglePasswordVisibility(): void {
    this.showPassword.update((current) => !current);
  }

  protected toggleConfirmPasswordVisibility(): void {
    this.showConfirmPassword.update((current) => !current);
  }

  protected isControlInvalid(
    controlName:
      | 'companyName'
      | 'adminName'
      | 'email'
      | 'phone'
      | 'password'
      | 'confirmPassword'
      | 'acceptTerms',
  ): boolean {
    const control = this.registerForm.controls[controlName];
    return control.invalid && (control.touched || this.submitted());
  }

  protected hasPasswordMismatch(): boolean {
    if (this.isTechnician()) {
      return false;
    }
    const confirmControl = this.registerForm.controls.confirmPassword;
    return (
      this.registerForm.hasError('passwordMismatch') &&
      (confirmControl.touched || confirmControl.dirty || this.submitted())
    );
  }

  protected barClass(barIndex: number): string {
    const strength = this.passwordStrength();
    if (barIndex > strength.activeBars) {
      return 'bg-ft-canvas border border-ft-neutral/30';
    }
    return strength.level === 'basic'
      ? 'bg-ft-accent border border-ft-accent'
      : 'bg-ft-info border border-ft-info';
  }

  protected strengthLabelClass(): string {
    const level = this.passwordStrength().level;
    if (level === 'basic') return 'text-ft-accent';
    if (level === 'medium' || level === 'high') return 'text-ft-info';
    return 'text-ft-muted';
  }

  protected onSubmit(): void {
    if (this.isSubmitting()) {
      return;
    }

    this.submitted.set(true);
    this.apiErrorMessage.set(null);
    this.apiErrorDetails.set([]);
    this.submittedPayload.set(null);
    this.joinedTechResult.set(null);
    this.registerForm.markAllAsTouched();

    if (this.registerForm.invalid) {
      this.apiErrorMessage.set(
        this.isTechnician()
          ? 'Revisa los campos obligatorios marcados antes de crear tu cuenta de técnico.'
          : 'Revisa los campos obligatorios marcados antes de continuar con el pago.',
      );
      return;
    }

    const raw = this.registerForm.getRawValue();

    if (raw.registerAsTechnician) {
      const fullName = raw.adminName.trim();
      const email = raw.email.trim().toLowerCase();
      const phone = raw.phone.trim();
      const trimmedInviteCode = raw.inviteCode.trim();

      if (trimmedInviteCode.length > 0) {
        this.isSubmitting.set(true);
        this.projectsService
          .joinByInvite({
            inviteCode: trimmedInviteCode,
            fullName,
            email,
            phone,
            password: raw.password,
            role: 'TECH',
          })
          .pipe(finalize(() => this.isSubmitting.set(false)))
          .subscribe({
            next: (response) => {
              this.joinedTechResult.set({ fullName, response });
            },
            error: (error: unknown) => {
              if (error instanceof ApiRequestError) {
                this.apiErrorMessage.set(error.message);
                this.apiErrorDetails.set(error.messages.length > 1 ? error.messages.slice(1) : []);
                return;
              }
              if (error instanceof Error && error.message.trim().length > 0) {
                this.apiErrorMessage.set(error.message);
                return;
              }
              this.apiErrorMessage.set(
                'No se pudo crear la cuenta de técnico con el código ingresado. Verifica el código e intenta de nuevo.',
              );
            },
          });
        return;
      }

      this.submittedPayload.set({
        companyName: '',
        fullName,
        email,
        phone,
        location: '',
        password: raw.password,
        registerAsTechnician: true,
        acceptTerms: raw.acceptTerms,
        planSlug: null,
      });
      return;
    }

    const trimmedLocation = raw.location.trim();
    const requestPayload: CreateCheckoutIntentRequest = {
      companyName: raw.companyName.trim(),
      adminName: raw.adminName.trim(),
      email: raw.email.trim().toLowerCase(),
      phone: raw.phone.trim(),
      ...(trimmedLocation ? { location: trimmedLocation } : {}),
      password: raw.password,
      planCode: this.selectedPlanCode(),
    };

    this.isSubmitting.set(true);
    this.billingService
      .createCheckoutIntent(requestPayload)
      .pipe(finalize(() => this.isSubmitting.set(false)))
      .subscribe({
        next: (intent) => {
          this.billingService.redirectToWompiCheckout(intent);
        },
        error: (error: unknown) => {
          if (error instanceof ApiRequestError) {
            this.apiErrorMessage.set(error.message);
            this.apiErrorDetails.set(error.messages.length > 1 ? error.messages.slice(1) : []);
            return;
          }
          if (error instanceof Error && error.message.trim().length > 0) {
            this.apiErrorMessage.set(error.message);
            return;
          }
          this.apiErrorMessage.set(
            'No se pudo iniciar el proceso de pago con Wompi. Intenta nuevamente.',
          );
        },
      });
  }

  private syncRoleValidators(isTech: boolean): void {
    const { companyName, confirmPassword } = this.registerForm.controls;

    if (isTech) {
      companyName.clearValidators();
      confirmPassword.clearValidators();
      this.showConfirmPassword.set(false);
    } else {
      companyName.setValidators([Validators.required]);
      confirmPassword.setValidators([Validators.required, Validators.minLength(8)]);
    }

    companyName.updateValueAndValidity({ emitEvent: false });
    confirmPassword.updateValueAndValidity({ emitEvent: false });
    this.registerForm.updateValueAndValidity({ emitEvent: false });
    this.submitted.set(false);
    this.apiErrorMessage.set(null);
    this.apiErrorDetails.set([]);
    this.submittedPayload.set(null);
    this.joinedTechResult.set(null);
  }
}
