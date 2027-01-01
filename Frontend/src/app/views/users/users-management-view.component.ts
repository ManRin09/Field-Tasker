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
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { ApiRequestError, type AuthProfileResponse } from '../../core/models/auth.model';
import type {
  PlanEligibilityItem,
  SubscriptionOverview,
} from '../../models/billing-subscription.model';
import { formatPlanDisplayName, isUnlimited } from '../../models/entitlements.model';
import {
  extractUserInitials,
  formatUserRoleLabel,
  type TenantUser,
  type UserAssignedProject,
  type UserFilterTab,
} from '../../models/tenant-user.model';
import { BillingService } from '../../services/billing.service';
import { ProjectsService } from '../../services/projects.service';
import { UsersService } from '../../services/users.service';

export const UNASSIGNED_PROJECT_SCOPE = '__UNASSIGNED__';

export type QuotaLevel = 'normal' | 'warning' | 'critical' | 'full' | 'unlimited';

interface FilterTabOption {
  readonly key: UserFilterTab;
  readonly label: string;
  readonly count: number;
}

interface QuotaState {
  readonly used: number;
  readonly limit: number | null;
  readonly limitLabel: string;
  readonly unlimited: boolean;
  readonly percent: number;
  readonly level: QuotaLevel;
}

interface ProjectScopeSummary {
  readonly project: UserAssignedProject;
  readonly totalCrew: number;
  readonly activeSupervisors: number;
  readonly activeTechnicians: number;
  readonly inactiveUsers: number;
  readonly supervisorsQuota: QuotaState;
  readonly techniciansQuota: QuotaState;
}

interface DowngradeHint {
  readonly planName: string;
  readonly excess: number;
  readonly limit: number;
  readonly message: string;
}

function resolveQuotaLevel(used: number, limit: number | null): {
  readonly unlimited: boolean;
  readonly percent: number;
  readonly level: QuotaLevel;
} {
  if (isUnlimited(limit) || !limit || limit <= 0) {
    return { unlimited: true, percent: 100, level: 'unlimited' };
  }
  const percent = Math.min(100, Math.round((used / limit) * 100));
  if (percent >= 100) {
    return { unlimited: false, percent, level: 'full' };
  }
  if (percent >= 95) {
    return { unlimited: false, percent, level: 'critical' };
  }
  if (percent >= 80) {
    return { unlimited: false, percent, level: 'warning' };
  }
  return { unlimited: false, percent, level: 'normal' };
}

@Component({
  selector: 'app-users-management-view',
  imports: [RouterLink, ReactiveFormsModule],
  templateUrl: './users-management-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class UsersManagementViewComponent {
  private readonly usersService = inject(UsersService);
  private readonly projectsService = inject(ProjectsService);
  private readonly billingService = inject(BillingService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly UNASSIGNED_PROJECT_SCOPE = UNASSIGNED_PROJECT_SCOPE;

  protected readonly loading = signal(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly actionFeedback = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  protected readonly allUsers = signal<readonly TenantUser[]>([]);
  protected readonly tenantProjects = signal<readonly UserAssignedProject[]>([]);
  protected readonly selectedProjectScope = signal<string | null>(
    this.route.snapshot.queryParamMap.get('projectId')?.trim() || null,
  );
  protected readonly profile = signal<AuthProfileResponse | null>(null);
  protected readonly overview = signal<SubscriptionOverview | null>(null);

  protected readonly activeFilter = signal<UserFilterTab>('ALL');
  protected readonly searchQuery = signal('');
  protected readonly processingUserId = signal<string | null>(null);

  protected readonly deactivateTarget = signal<TenantUser | null>(null);
  protected readonly createModalOpen = signal(false);
  protected readonly creatingUser = signal(false);
  protected readonly createError = signal<string | null>(null);

  protected readonly createUserForm = this.fb.group({
    fullName: ['', [Validators.required, Validators.maxLength(160)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(255)]],
    phone: ['', [Validators.required, Validators.maxLength(40)]],
    role: ['TECH' as 'TECH' | 'SUPERVISOR', [Validators.required]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
  });

  protected readonly crewUsers = computed<readonly TenantUser[]>(() =>
    this.allUsers().filter((user) => user.role !== 'ADMIN'),
  );

  protected readonly companyName = computed(
    () => this.profile()?.tenant.name?.trim() || 'Tu organización',
  );

  protected readonly currentPlan = computed<PlanEligibilityItem | null>(() => {
    const plans = this.overview()?.plans ?? [];
    return plans.find((plan) => plan.isCurrentPlan) ?? null;
  });

  protected readonly planBadgeLabel = computed<string | null>(() => {
    const raw =
      this.overview()?.subscription.planCode ?? this.profile()?.tenant.planCode ?? null;
    if (!raw) {
      return null;
    }
    return formatPlanDisplayName(raw);
  });

  protected readonly isSubscriptionExpired = computed(() => {
    const ov = this.overview();
    if (ov) {
      return Boolean(ov.subscription.isExpired);
    }
    const subStatus = this.profile()?.tenant.subscriptionStatus;
    return Boolean(subStatus && subStatus !== 'ACTIVE');
  });

  protected readonly availableProjects = computed<readonly UserAssignedProject[]>(() => {
    const byId = new Map<string, UserAssignedProject>();
    for (const project of this.tenantProjects()) {
      if (!byId.has(project.id)) {
        byId.set(project.id, project);
      }
    }
    for (const user of this.crewUsers()) {
      for (const project of user.assignedProjects) {
        if (!byId.has(project.id)) {
          byId.set(project.id, project);
        }
      }
    }
    return [...byId.values()];
  });

  protected readonly unassignedCrewUsers = computed<readonly TenantUser[]>(() =>
    this.crewUsers().filter((user) => user.assignedProjects.length === 0),
  );

  protected readonly effectiveProjectScope = computed<string>(() => {
    const selected = this.selectedProjectScope();
    if (selected === UNASSIGNED_PROJECT_SCOPE) {
      return UNASSIGNED_PROJECT_SCOPE;
    }
    const projects = this.availableProjects();
    if (selected && projects.some((project) => project.id === selected)) {
      return selected;
    }
    if (projects.length > 0) {
      return projects[0].id;
    }
    return UNASSIGNED_PROJECT_SCOPE;
  });

  protected readonly selectedProject = computed<UserAssignedProject | null>(() => {
    const scope = this.effectiveProjectScope();
    if (scope === UNASSIGNED_PROJECT_SCOPE) {
      return null;
    }
    return this.availableProjects().find((project) => project.id === scope) ?? null;
  });

  protected readonly scopedCrewUsers = computed<readonly TenantUser[]>(() => {
    const project = this.selectedProject();
    if (!project) {
      return this.unassignedCrewUsers();
    }
    return this.crewUsers().filter((user) =>
      user.assignedProjects.some((assigned) => assigned.id === project.id),
    );
  });

  protected readonly projectSummaries = computed<readonly ProjectScopeSummary[]>(() => {
    const crew = this.crewUsers();
    const plan = this.currentPlan();
    const supLimit = plan?.limits.maxSupervisors ?? null;
    const techLimit = plan?.maxTechnicians ?? plan?.limits.maxTechnicians ?? null;

    return this.availableProjects().map((project) => {
      const members = crew.filter((user) =>
        user.assignedProjects.some((assigned) => assigned.id === project.id),
      );
      const activeSupervisors = members.filter(
        (user) => user.role === 'SUPERVISOR' && this.isUserActiveInProject(user, project.id),
      ).length;
      const activeTechnicians = members.filter(
        (user) => user.role === 'TECH' && this.isUserActiveInProject(user, project.id),
      ).length;
      const inactiveUsers = members.filter(
        (user) => !this.isUserActiveInProject(user, project.id),
      ).length;

      const supState = resolveQuotaLevel(activeSupervisors, supLimit);
      const techState = resolveQuotaLevel(activeTechnicians, techLimit);

      return {
        project,
        totalCrew: members.length,
        activeSupervisors,
        activeTechnicians,
        inactiveUsers,
        supervisorsQuota: {
          used: activeSupervisors,
          limit: supLimit,
          limitLabel: supState.unlimited ? 'Ilimitado' : String(supLimit),
          ...supState,
        },
        techniciansQuota: {
          used: activeTechnicians,
          limit: techLimit,
          limitLabel: techState.unlimited ? 'Ilimitado' : String(techLimit),
          ...techState,
        },
      };
    });
  });

  protected readonly activeSupervisorsCount = computed(
    () =>
      this.scopedCrewUsers().filter(
        (user) => user.role === 'SUPERVISOR' && this.isUserActiveInScope(user),
      ).length,
  );

  protected readonly activeTechniciansCount = computed(
    () =>
      this.scopedCrewUsers().filter(
        (user) => user.role === 'TECH' && this.isUserActiveInScope(user),
      ).length,
  );

  protected readonly inactiveUsersCount = computed(
    () => this.scopedCrewUsers().filter((user) => !this.isUserActiveInScope(user)).length,
  );

  protected readonly supervisorsQuota = computed<QuotaState>(() => {
    const limit = this.currentPlan()?.limits.maxSupervisors ?? null;
    const used = this.activeSupervisorsCount();
    const state = resolveQuotaLevel(used, limit);
    return {
      used,
      limit,
      limitLabel: state.unlimited ? 'Ilimitado' : String(limit),
      ...state,
    };
  });

  protected readonly techniciansQuota = computed<QuotaState>(() => {
    const plan = this.currentPlan();
    const limit = plan?.maxTechnicians ?? plan?.limits.maxTechnicians ?? null;
    const used = this.activeTechniciansCount();
    const state = resolveQuotaLevel(used, limit);
    return {
      used,
      limit,
      limitLabel: state.unlimited ? 'Ilimitado' : String(limit),
      ...state,
    };
  });

  protected readonly downgradeTechHints = computed<readonly DowngradeHint[]>(() => {
    const plans = this.overview()?.plans ?? [];
    const hints: DowngradeHint[] = [];
    for (const plan of plans) {
      if (!plan.isDowngrade) {
        continue;
      }
      const techReason = plan.reasons.find((reason) => reason.type === 'TECHNICIANS');
      if (techReason && techReason.type === 'TECHNICIANS') {
        const excess = techReason.excess ?? Math.max(0, techReason.current - techReason.limit);
        if (excess > 0) {
          hints.push({
            planName: plan.name,
            excess,
            limit: techReason.limit,
            message: `Para bajar a ${plan.name} debes desactivar ${excess} ${excess === 1 ? 'técnico' : 'técnicos'}.`,
          });
        }
      }
    }
    return hints;
  });

  protected readonly filterTabs = computed<readonly FilterTabOption[]>(() => {
    const crew = this.scopedCrewUsers();
    return [
      { key: 'ALL', label: 'Todos', count: crew.length },
      {
        key: 'SUPERVISOR',
        label: 'Supervisores',
        count: crew.filter((u) => u.role === 'SUPERVISOR').length,
      },
      {
        key: 'TECH',
        label: 'Técnicos',
        count: crew.filter((u) => u.role === 'TECH').length,
      },
      {
        key: 'ACTIVE',
        label: 'Activos',
        count: crew.filter((u) => this.isUserActiveInScope(u)).length,
      },
      {
        key: 'INACTIVE',
        label: 'Inactivos',
        count: crew.filter((u) => !this.isUserActiveInScope(u)).length,
      },
    ];
  });

  protected readonly filteredUsers = computed<readonly TenantUser[]>(() => {
    const filter = this.activeFilter();
    const query = this.searchQuery().trim().toLowerCase();

    return this.scopedCrewUsers().filter((user) => {
      if (filter === 'SUPERVISOR' && user.role !== 'SUPERVISOR') {
        return false;
      }
      if (filter === 'TECH' && user.role !== 'TECH') {
        return false;
      }
      if (filter === 'ACTIVE' && !this.isUserActiveInScope(user)) {
        return false;
      }
      if (filter === 'INACTIVE' && this.isUserActiveInScope(user)) {
        return false;
      }

      if (!query) {
        return true;
      }

      const searchable = `${user.fullName} ${user.email} ${user.phone}`.toLowerCase();
      return searchable.includes(query);
    });
  });

  protected readonly hasActiveFilters = computed(
    () => this.activeFilter() !== 'ALL' || this.searchQuery().trim().length > 0,
  );

  protected readonly extractInitials = extractUserInitials;
  protected readonly formatRoleLabel = formatUserRoleLabel;

  constructor() {
    this.loadData();
  }

  protected loadData(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    forkJoin({
      users: this.usersService.listUsers({ page: 1, limit: 100 }),
      profile: this.projectsService.getAuthProfile().pipe(catchError(() => of(null))),
      overview: this.billingService.getSubscriptionOverview().pipe(catchError(() => of(null))),
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: ({ users, profile, overview }) => {
          this.allUsers.set(users.items);
          this.tenantProjects.set(users.projects ?? []);
          this.profile.set(profile);
          this.overview.set(overview);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudo cargar el listado de supervisores y técnicos.',
          );
        },
      });
  }

  protected selectProjectScope(scopeId: string): void {
    this.selectedProjectScope.set(scopeId);
    this.activeFilter.set('ALL');
    this.searchQuery.set('');
  }

  protected setFilter(tab: UserFilterTab): void {
    this.activeFilter.set(tab);
  }

  protected onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input.value);
  }

  protected clearFilters(): void {
    this.activeFilter.set('ALL');
    this.searchQuery.set('');
  }

  protected dismissFeedback(): void {
    this.actionFeedback.set(null);
  }

  protected dismissActionError(): void {
    this.actionError.set(null);
  }

  protected onRoleChange(
    user: TenantUser,
    nextRoleRaw: string,
    selectEl?: HTMLSelectElement,
  ): void {
    if (
      this.isSubscriptionExpired() ||
      this.processingUserId() !== null ||
      (nextRoleRaw !== 'SUPERVISOR' && nextRoleRaw !== 'TECH')
    ) {
      if (selectEl) {
        selectEl.value = user.role;
      }
      return;
    }

    if (nextRoleRaw === user.role) {
      return;
    }

    this.processingUserId.set(user.id);
    this.clearActionBanners();

    this.usersService
      .updateUser(user.id, { role: nextRoleRaw })
      .pipe(finalize(() => this.processingUserId.set(null)))
      .subscribe({
        next: (updated) => {
          this.replaceLocalUser(updated);
          this.actionFeedback.set(
            `Rol de ${updated.fullName} actualizado a ${formatUserRoleLabel(updated.role)}.`,
          );
          this.refreshOverviewOnly();
        },
        error: (error: unknown) => {
          if (selectEl) {
            selectEl.value = user.role;
          }
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible cambiar el rol del usuario.',
          );
        },
      });
  }

  protected isUserActiveInProject(user: TenantUser, projectId: string): boolean {
    const membership = user.assignedProjects.find((p) => p.id === projectId);
    return (membership?.isActive ?? true) && user.isActive;
  }

  protected isUserActiveInScope(user: TenantUser): boolean {
    const project = this.selectedProject();
    if (!project) {
      return user.isActive;
    }
    return this.isUserActiveInProject(user, project.id);
  }

  protected requestDeactivate(user: TenantUser): void {
    if (!this.isUserActiveInScope(user) || this.processingUserId() !== null) {
      return;
    }
    this.clearActionBanners();
    this.deactivateTarget.set(user);
  }

  protected cancelDeactivate(): void {
    this.deactivateTarget.set(null);
  }

  protected confirmDeactivate(): void {
    const target = this.deactivateTarget();
    if (!target || this.processingUserId() !== null) {
      return;
    }

    const project = this.selectedProject();
    this.processingUserId.set(target.id);
    this.clearActionBanners();

    if (project) {
      this.projectsService
        .updateProjectMemberActive(project.id, target.id, false)
        .pipe(finalize(() => this.processingUserId.set(null)))
        .subscribe({
          next: () => {
            this.deactivateTarget.set(null);
            this.updateLocalMemberActive(target.id, project.id, false);
            this.actionFeedback.set(
              `Se desactivó a ${target.fullName} en ${project.name}. Su estado en otros proyectos no cambió y su cupo ya quedó disponible.`,
            );
            this.refreshOverviewOnly();
          },
          error: (error: unknown) => {
            this.deactivateTarget.set(null);
            this.actionError.set(
              error instanceof ApiRequestError
                ? error.message
                : 'No fue posible desactivar el usuario en este proyecto.',
            );
          },
        });
      return;
    }

    this.usersService
      .deactivateUser(target.id)
      .pipe(finalize(() => this.processingUserId.set(null)))
      .subscribe({
        next: (updated) => {
          this.deactivateTarget.set(null);
          this.replaceLocalUser(updated);
          this.actionFeedback.set(
            `Se desactivó a ${updated.fullName}. Su cupo ya quedó disponible.`,
          );
          this.refreshOverviewOnly();
        },
        error: (error: unknown) => {
          this.deactivateTarget.set(null);
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible desactivar el usuario.',
          );
        },
      });
  }

  protected activateUser(user: TenantUser): void {
    if (
      this.isUserActiveInScope(user) ||
      this.isSubscriptionExpired() ||
      this.processingUserId() !== null
    ) {
      return;
    }

    const project = this.selectedProject();
    this.processingUserId.set(user.id);
    this.clearActionBanners();

    if (project) {
      this.projectsService
        .updateProjectMemberActive(project.id, user.id, true)
        .pipe(finalize(() => this.processingUserId.set(null)))
        .subscribe({
          next: () => {
            this.updateLocalMemberActive(user.id, project.id, true);
            this.actionFeedback.set(
              `${user.fullName} fue reactivado correctamente en ${project.name}.`,
            );
            this.refreshOverviewOnly();
          },
          error: (error: unknown) => {
            this.actionError.set(
              error instanceof ApiRequestError
                ? error.message
                : 'No fue posible reactivar al usuario en este proyecto.',
            );
          },
        });
      return;
    }

    this.usersService
      .updateUser(user.id, { isActive: true })
      .pipe(finalize(() => this.processingUserId.set(null)))
      .subscribe({
        next: (updated) => {
          this.replaceLocalUser(updated);
          this.actionFeedback.set(`${updated.fullName} fue reactivado correctamente.`);
          this.refreshOverviewOnly();
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible reactivar al usuario.',
          );
        },
      });
  }

  protected openCreateModal(): void {
    if (this.isSubscriptionExpired()) {
      return;
    }
    this.createError.set(null);
    this.createUserForm.reset({
      fullName: '',
      email: '',
      phone: '',
      role: 'TECH',
      password: '',
    });
    this.createModalOpen.set(true);
  }

  protected closeCreateModal(): void {
    this.createModalOpen.set(false);
    this.createError.set(null);
  }

  protected submitCreateUser(): void {
    if (this.creatingUser() || this.isSubscriptionExpired()) {
      return;
    }

    this.createUserForm.markAllAsTouched();
    if (this.createUserForm.invalid) {
      this.createError.set(
        'Completa todos los campos obligatorios (contraseña mínima de 8 caracteres).',
      );
      return;
    }

    const raw = this.createUserForm.getRawValue();
    this.creatingUser.set(true);
    this.createError.set(null);
    this.clearActionBanners();

    this.usersService
      .createUser({
        fullName: raw.fullName.trim(),
        email: raw.email.trim().toLowerCase(),
        phone: raw.phone.trim(),
        role: raw.role,
        password: raw.password,
        isActive: true,
      })
      .pipe(finalize(() => this.creatingUser.set(false)))
      .subscribe({
        next: (created) => {
          this.allUsers.update((current) => [created, ...current]);
          this.selectedProjectScope.set(
            created.assignedProjects.length > 0
              ? created.assignedProjects[0].id
              : UNASSIGNED_PROJECT_SCOPE,
          );
          this.activeFilter.set('ALL');
          this.searchQuery.set('');
          this.closeCreateModal();
          this.actionFeedback.set(
            `${created.fullName} fue registrado como ${formatUserRoleLabel(created.role)}.`,
          );
          this.refreshOverviewOnly();
        },
        error: (error: unknown) => {
          this.createError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible registrar el usuario.',
          );
        },
      });
  }

  private replaceLocalUser(updated: TenantUser): void {
    this.allUsers.update((current) =>
      current.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  private updateLocalMemberActive(
    userId: string,
    projectId: string,
    isActive: boolean,
  ): void {
    this.allUsers.update((current) =>
      current.map((item) =>
        item.id !== userId
          ? item
          : {
              ...item,
              assignedProjects: item.assignedProjects.map((project) =>
                project.id === projectId ? { ...project, isActive } : project,
              ),
            },
      ),
    );
  }

  private refreshOverviewOnly(): void {
    this.billingService
      .getSubscriptionOverview()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        catchError(() => of(null)),
      )
      .subscribe((data) => {
        if (data) {
          this.overview.set(data);
        }
      });
  }

  private clearActionBanners(): void {
    this.actionFeedback.set(null);
    this.actionError.set(null);
  }
}
