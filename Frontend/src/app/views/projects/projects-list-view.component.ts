import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { PlanUsageBarComponent } from '../../components/billing/plan-usage-bar/plan-usage-bar.component';
import {
  ApiRequestError,
  AuthProfileResponse,
  resolveProjectPermissions,
} from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { ProjectSummary } from '../../models/project-detail.model';
import { EntitlementsService } from '../../services/entitlements.service';
import { ProjectsService } from '../../services/projects.service';

@Component({
  selector: 'app-projects-list-view',
  imports: [RouterLink, ReactiveFormsModule, PlanUsageBarComponent],
  templateUrl: './projects-list-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ProjectsListViewComponent {
  private readonly projectsService = inject(ProjectsService);
  private readonly entitlementsService = inject(EntitlementsService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly profile = signal<AuthProfileResponse | null>(null);
  protected readonly projects = signal<readonly ProjectSummary[]>([]);
  protected readonly entitlements = this.entitlementsService.entitlements;
  protected readonly upgradeNotice = this.entitlementsService.upgradeNotice;
  protected readonly showCreateModal = signal(false);
  protected readonly creating = signal(false);
  protected readonly createError = signal<string | null>(null);

  protected readonly permissions = computed(() =>
    resolveProjectPermissions(this.profile()?.role ?? this.authService.getCurrentUser()?.role),
  );

  protected readonly createForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(160)]],
    clientName: ['', [Validators.required, Validators.maxLength(160)]],
    city: ['Bogotá', [Validators.maxLength(100)]],
    address: ['', [Validators.maxLength(200)]],
    description: ['', [Validators.maxLength(1000)]],
  });

  constructor() {
    this.loadProjects();
  }

  protected loadProjects(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    forkJoin({
      profile: this.projectsService.getAuthProfile(),
      projects: this.projectsService.listProjects(),
      entitlements: this.entitlementsService.fetchEntitlements().pipe(catchError(() => of(null))),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ profile, projects }) => {
          this.profile.set(profile);
          this.projects.set(projects);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudieron cargar los proyectos de tu empresa.',
          );
        },
      });
  }

  protected dismissUpgradeNotice(): void {
    this.entitlementsService.dismissUpgradeNotice();
  }

  protected openCreateModal(): void {
    if (!this.permissions().canCreateProject) {
      return;
    }
    this.createError.set(null);
    this.showCreateModal.set(true);
  }

  protected closeCreateModal(): void {
    this.showCreateModal.set(false);
    this.createError.set(null);
  }

  protected submitCreateProject(): void {
    if (!this.permissions().canCreateProject || this.creating()) {
      return;
    }

    this.createForm.markAllAsTouched();
    if (this.createForm.invalid) {
      this.createError.set('Completa el nombre del proyecto y el cliente.');
      return;
    }

    const raw = this.createForm.getRawValue();
    this.creating.set(true);
    this.createError.set(null);

    this.projectsService
      .createProject({
        name: raw.name.trim(),
        clientName: raw.clientName.trim(),
        city: raw.city.trim() || undefined,
        address: raw.address.trim() || undefined,
        description: raw.description.trim() || undefined,
      })
      .pipe(finalize(() => this.creating.set(false)))
      .subscribe({
        next: (created) => {
          this.showCreateModal.set(false);
          this.entitlementsService.dismissUpgradeNotice();
          this.entitlementsService.refresh();
          this.createForm.reset({ name: '', clientName: '', city: 'Bogotá', address: '', description: '' });
          void this.router.navigate(['/projects', created.id]);
        },
        error: (error: unknown) => {
          const notice = this.entitlementsService.handleEntitlementError(error);
          if (notice) {
            this.showCreateModal.set(false);
            this.createError.set(null);
            return;
          }
          this.createError.set(
            error instanceof ApiRequestError ? error.message : 'No fue posible crear el proyecto.',
          );
        },
      });
  }

  protected logout(): void {
    this.entitlementsService.reset();
    this.authService.clearSession();
    void this.router.navigate(['/auth/login']);
  }

  protected roleLabel(role: string | undefined): string {
    switch (role) {
      case 'ADMIN':
        return 'Administrador';
      case 'SUPERVISOR':
        return 'Supervisor';
      case 'TECH':
        return 'Técnico';
      default:
        return 'Usuario';
    }
  }
}
