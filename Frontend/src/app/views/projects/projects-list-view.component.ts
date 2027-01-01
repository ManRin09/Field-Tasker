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
import { Router } from '@angular/router';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  finalize,
  forkJoin,
  of,
  Subject,
  switchMap,
} from 'rxjs';
import { PlanUsageBarComponent } from '../../components/billing/plan-usage-bar/plan-usage-bar.component';
import { LeafletLocationMapComponent } from '../../components/maps/leaflet-location-map/leaflet-location-map.component';
import { HasRoleDirective } from '../../core/directives/has-role.directive';
import {
  ApiRequestError,
  AuthProfileResponse,
  resolveProjectPermissions,
} from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { formatPlanDisplayName } from '../../models/entitlements.model';
import { ProjectStatus, ProjectSummary } from '../../models/project-detail.model';
import { EntitlementsService } from '../../services/entitlements.service';
import { GeolocationRequestError, GeolocationService } from '../../services/geolocation.service';
import { ProjectsService } from '../../services/projects.service';
import { ProjectCardComponent } from './components/project-card/project-card.component';
import { ProjectsHeaderComponent } from './components/projects-header/projects-header.component';
import { ProjectsSubheaderComponent } from './components/projects-subheader/projects-subheader.component';
import {
  extractCompanyInitials,
  mapFilterToApiStatus,
  mapSummaryToCardViewModel,
  ProjectCardViewModel,
  ProjectFilterStatus,
} from './models/project-card-view.model';

@Component({
  selector: 'app-projects-list-view',
  imports: [
    ReactiveFormsModule,
    ProjectsHeaderComponent,
    ProjectsSubheaderComponent,
    ProjectCardComponent,
    PlanUsageBarComponent,
    LeafletLocationMapComponent,
    HasRoleDirective,
  ],
  templateUrl: './projects-list-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ProjectsListViewComponent {
  private readonly projectsService = inject(ProjectsService);
  private readonly geolocationService = inject(GeolocationService);
  private readonly entitlementsService = inject(EntitlementsService);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  private readonly searchInput$ = new Subject<string>();

  protected readonly loading = signal(true);
  protected readonly filtering = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly actionFeedback = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  protected readonly profile = signal<AuthProfileResponse | null>(null);
  protected readonly rawProjects = signal<readonly ProjectSummary[]>([]);
  protected readonly searchQuery = signal<string>('');
  protected readonly activeFilter = signal<ProjectFilterStatus>('all');
  protected readonly hasUnreadNotifications = signal<boolean>(false);
  protected readonly notificationsOpen = signal<boolean>(false);

  protected readonly entitlements = this.entitlementsService.entitlements;
  protected readonly upgradeNotice = this.entitlementsService.upgradeNotice;

  // Modal Crear / Editar proyecto (exclusivo de Proyectos — sin tareas)
  protected readonly modalMode = signal<'CREATE' | 'EDIT' | null>(null);
  protected readonly editingProject = signal<ProjectCardViewModel | null>(null);
  protected readonly savingProject = signal(false);
  protected readonly formError = signal<string | null>(null);

  // Ubicación inicial al crear proyecto
  protected readonly createLocationEnabled = signal(false);
  protected readonly createLatitude = signal<number | null>(null);
  protected readonly createLongitude = signal<number | null>(null);
  protected readonly createProjectAddress = signal('');
  protected readonly detectingCreateLocation = signal(false);
  protected readonly createLocationError = signal<string | null>(null);

  // Modal Confirmación Eliminar proyecto
  protected readonly deletingTarget = signal<ProjectCardViewModel | null>(null);
  protected readonly deletingInProgress = signal(false);

  protected readonly projectForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(160)]],
    city: ['', [Validators.required, Validators.maxLength(100)]],
    address: ['', [Validators.maxLength(200)]],
    clientName: ['', [Validators.maxLength(160)]],
    description: ['', [Validators.maxLength(1000)]],
    status: ['ACTIVE' as ProjectStatus],
    progressPercent: [0, [Validators.min(0), Validators.max(100)]],
  });

  protected readonly permissions = computed(() =>
    resolveProjectPermissions(this.profile()?.role ?? this.authService.getCurrentUser()?.role),
  );

  protected readonly companyName = computed(
    () => this.profile()?.tenant.name ?? 'Mi organización',
  );

  protected readonly companyInitials = computed(() =>
    extractCompanyInitials(this.profile()?.tenant.name),
  );

  protected readonly planLabel = computed(() => {
    const entitlementPlan = this.entitlementsService.planLabel();
    if (entitlementPlan) {
      return `Plan ${entitlementPlan}`;
    }
    const profilePlan = this.profile()?.tenant.planCode;
    return profilePlan ? `Plan ${formatPlanDisplayName(profilePlan)}` : '';
  });

  protected readonly projectCards = computed<readonly ProjectCardViewModel[]>(() =>
    this.rawProjects().map(mapSummaryToCardViewModel),
  );

  protected readonly visibleCount = computed(() => this.projectCards().length);

  protected readonly hasActiveFilters = computed(
    () => this.searchQuery().trim().length > 0 || this.activeFilter() !== 'all',
  );

  constructor() {
    this.searchInput$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap(() => this.fetchFilteredProjectsStream()),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();

    this.loadInitialData();
  }

  protected loadInitialData(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    forkJoin({
      profile: this.projectsService.getAuthProfile(),
      projects: this.projectsService.listProjects(this.buildCurrentQuery()),
      entitlements: this.entitlementsService.fetchEntitlements().pipe(catchError(() => of(null))),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ profile, projects }) => {
          this.profile.set(profile);
          this.rawProjects.set(projects);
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

  protected onSearchChange(nextQuery: string): void {
    this.searchQuery.set(nextQuery);
    this.searchInput$.next(nextQuery);
  }

  protected onFilterChange(nextFilter: ProjectFilterStatus): void {
    if (this.activeFilter() === nextFilter) {
      return;
    }
    this.activeFilter.set(nextFilter);
    this.fetchFilteredProjectsStream().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  protected clearFilters(): void {
    this.searchQuery.set('');
    this.activeFilter.set('all');
    this.fetchFilteredProjectsStream().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
  }

  protected openCreateModal(): void {
    if (!this.permissions().canCreateProject) {
      this.actionError.set('Solo un administrador puede crear proyectos.');
      return;
    }
    this.clearActionBanners();
    this.editingProject.set(null);
    this.formError.set(null);
    this.projectForm.reset({
      name: '',
      city: '',
      address: '',
      clientName: '',
      description: '',
      status: 'ACTIVE',
      progressPercent: 0,
    });
    this.createLocationEnabled.set(false);
    this.createLatitude.set(null);
    this.createLongitude.set(null);
    this.createProjectAddress.set('');
    this.createLocationError.set(null);
    this.modalMode.set('CREATE');
  }

  protected onCreateLocationToggle(enabled: boolean): void {
    this.createLocationEnabled.set(enabled);
    this.createLocationError.set(null);
  }

  protected async detectCreateProjectLocation(): Promise<void> {
    if (this.detectingCreateLocation()) {
      return;
    }
    this.detectingCreateLocation.set(true);
    this.createLocationError.set(null);
    this.createLocationEnabled.set(true);
    try {
      const coords = await this.geolocationService.getCurrentPosition();
      this.createLatitude.set(coords.latitude);
      this.createLongitude.set(coords.longitude);
    } catch (error: unknown) {
      this.createLocationError.set(
        error instanceof GeolocationRequestError
          ? error.message
          : 'No se pudo detectar tu ubicación actual. Puedes fijar el pin en el mapa o crear el proyecto sin ubicación.',
      );
    } finally {
      this.detectingCreateLocation.set(false);
    }
  }

  protected onCreateMapCoordinatesChange(coords: {
    readonly latitude: number;
    readonly longitude: number;
  }): void {
    this.createLocationEnabled.set(true);
    this.createLatitude.set(coords.latitude);
    this.createLongitude.set(coords.longitude);
    this.createLocationError.set(null);
  }

  protected openEditModal(project: ProjectCardViewModel): void {
    if (!this.permissions().canEditProject) {
      this.actionError.set('No cuentas con permisos suficientes para editar proyectos.');
      return;
    }
    this.clearActionBanners();
    this.editingProject.set(project);
    this.formError.set(null);
    this.projectForm.reset({
      name: project.name,
      city: project.city === 'Sin ciudad' ? '' : project.city,
      address: project.address,
      clientName: project.clientName,
      description: project.description,
      status: project.apiStatus,
      progressPercent: project.progressPercent,
    });
    this.modalMode.set('EDIT');
  }

  protected closeProjectModal(): void {
    this.modalMode.set(null);
    this.editingProject.set(null);
    this.formError.set(null);
  }

  protected submitProjectForm(): void {
    const mode = this.modalMode();
    if (!mode || this.savingProject()) {
      return;
    }

    this.projectForm.markAllAsTouched();
    if (this.projectForm.invalid) {
      this.formError.set('Completa el nombre del proyecto y la ciudad / sede operativa.');
      return;
    }

    const raw = this.projectForm.getRawValue();
    this.savingProject.set(true);
    this.formError.set(null);
    this.clearActionBanners();

    if (mode === 'CREATE') {
      const hasCoords =
        this.createLatitude() !== null && this.createLongitude() !== null;
      const locEnabled = this.createLocationEnabled() && hasCoords;
      const resolvedProjectAddress =
        this.createProjectAddress().trim() || raw.address.trim() || undefined;

      this.projectsService
        .createProject({
          name: raw.name.trim(),
          city: raw.city.trim(),
          address: raw.address.trim() || undefined,
          clientName: raw.clientName.trim() || undefined,
          description: raw.description.trim() || undefined,
          status: raw.status,
          progressPercent: raw.status === 'COMPLETED' ? 100 : Number(raw.progressPercent),
          projectLocationEnabled: locEnabled,
          projectLatitude: locEnabled ? this.createLatitude() : null,
          projectLongitude: locEnabled ? this.createLongitude() : null,
          projectAddress: resolvedProjectAddress,
        })
        .pipe(finalize(() => this.savingProject.set(false)))
        .subscribe({
          next: (created) => {
            this.closeProjectModal();
            this.entitlementsService.dismissUpgradeNotice();
            this.actionFeedback.set(`Proyecto "${created.name}" creado correctamente.`);
            this.refreshProjectsAndEntitlements();
          },
          error: (error: unknown) => this.handleCrudError(error, 'No fue posible crear el proyecto.'),
        });
      return;
    }

    const target = this.editingProject();
    if (!target) {
      this.savingProject.set(false);
      return;
    }

    this.projectsService
      .updateProject(target.id, {
        name: raw.name.trim(),
        city: raw.city.trim(),
        address: raw.address.trim(),
        clientName: raw.clientName.trim(),
        description: raw.description.trim(),
        status: raw.status,
        progressPercent: raw.status === 'COMPLETED' ? 100 : Number(raw.progressPercent),
      })
      .pipe(finalize(() => this.savingProject.set(false)))
      .subscribe({
        next: (updated) => {
          this.closeProjectModal();
          this.actionFeedback.set(`Proyecto "${updated.name}" actualizado correctamente.`);
          this.refreshProjectsAndEntitlements();
        },
        error: (error: unknown) =>
          this.handleCrudError(error, 'No fue posible actualizar el proyecto.'),
      });
  }

  protected openDeleteConfirm(project: ProjectCardViewModel): void {
    if (!this.permissions().canDeleteProject) {
      this.actionError.set('No cuentas con permisos suficientes para eliminar proyectos.');
      return;
    }
    this.clearActionBanners();
    this.deletingTarget.set(project);
  }

  protected closeDeleteConfirm(): void {
    this.deletingTarget.set(null);
  }

  protected confirmDeleteProject(): void {
    const target = this.deletingTarget();
    if (!target || this.deletingInProgress()) {
      return;
    }

    this.deletingInProgress.set(true);
    this.clearActionBanners();

    this.projectsService
      .deleteProject(target.id)
      .pipe(finalize(() => this.deletingInProgress.set(false)))
      .subscribe({
        next: () => {
          this.deletingTarget.set(null);
          this.rawProjects.update((items) => items.filter((item) => item.id !== target.id));
          this.actionFeedback.set(`Proyecto "${target.name}" eliminado correctamente.`);
          this.entitlementsService.refresh();
        },
        error: (error: unknown) => {
          this.deletingTarget.set(null);
          this.handleCrudError(error, 'No fue posible eliminar el proyecto.');
        },
      });
  }

  protected onNotificationsClick(): void {
    this.hasUnreadNotifications.set(false);
    this.notificationsOpen.update((open) => !open);
  }

  protected closeNotifications(): void {
    this.notificationsOpen.set(false);
  }

  protected logout(): void {
    this.entitlementsService.reset();
    this.authService.logout().subscribe(() => {
      void this.router.navigate(['/auth/login']);
    });
  }

  protected dismissActionFeedback(): void {
    this.actionFeedback.set(null);
  }

  protected dismissActionError(): void {
    this.actionError.set(null);
  }

  protected dismissUpgradeNotice(): void {
    this.entitlementsService.dismissUpgradeNotice();
  }

  private buildCurrentQuery(): { search?: string; status?: ProjectStatus } {
    const search = this.searchQuery().trim();
    const status = mapFilterToApiStatus(this.activeFilter());
    return {
      ...(search ? { search } : {}),
      ...(status ? { status } : {}),
    };
  }

  private fetchFilteredProjectsStream() {
    this.filtering.set(true);
    this.errorMessage.set(null);
    return this.projectsService.listProjects(this.buildCurrentQuery()).pipe(
      catchError((error: unknown) => {
        this.errorMessage.set(
          error instanceof ApiRequestError
            ? error.message
            : 'No se pudo consultar la lista de proyectos.',
        );
        return of<readonly ProjectSummary[]>(this.rawProjects());
      }),
      finalize(() => this.filtering.set(false)),
      switchMap((projects) => {
        this.rawProjects.set(projects);
        return of(projects);
      }),
    );
  }

  private refreshProjectsAndEntitlements(): void {
    this.fetchFilteredProjectsStream().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    this.entitlementsService.refresh();
  }

  private handleCrudError(error: unknown, fallbackMessage: string): void {
    const notice = this.entitlementsService.handleEntitlementError(error);
    if (notice) {
      this.closeProjectModal();
      return;
    }

    const message =
      error instanceof ApiRequestError
        ? error.statusCode === 403
          ? `Permisos insuficientes: ${error.message}`
          : error.message
        : fallbackMessage;

    if (this.modalMode()) {
      this.formError.set(message);
    } else {
      this.actionError.set(message);
    }
  }

  private clearActionBanners(): void {
    this.actionFeedback.set(null);
    this.actionError.set(null);
  }
}
