import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { catchError, combineLatest, filter, finalize, forkJoin, of, startWith } from 'rxjs';
import { ActasFileExplorerComponent } from '../../../components/actas/actas-file-explorer/actas-file-explorer.component';
import { PlanUsageBarComponent } from '../../../components/billing/plan-usage-bar/plan-usage-bar.component';
import { LeafletLocationMapComponent } from '../../../components/maps/leaflet-location-map/leaflet-location-map.component';
import { ProjectSettingsSectionComponent } from '../../../components/projects/project-settings-section/project-settings-section.component';
import { ProjectTasksSectionComponent } from '../../../components/tasks/project-tasks-section/project-tasks-section.component';
import {
  ApiRequestError,
  AuthProfileResponse,
  normalizeUserRole,
  resolveProjectPermissions,
  UserRole,
} from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import {
  ProjectActaItem,
  ProjectCrewMember,
  ProjectDetail,
  ProjectMemberLocation,
  ProjectPendingMember,
  ProjectStatus,
  ProjectTaskItem,
  ProjectTaskStatus,
} from '../../../models/project-detail.model';
import { EntitlementsService } from '../../../services/entitlements.service';
import { GeolocationRequestError, GeolocationService } from '../../../services/geolocation.service';
import { ProjectsService } from '../../../services/projects.service';

export type ProjectSectionKey =
  | 'resumen'
  | 'tareas'
  | 'cuadrillas'
  | 'actas'
  | 'evidencias'
  | 'ubicacion'
  | 'configuracion';

interface SidebarNavItem {
  readonly key: ProjectSectionKey;
  readonly label: string;
  readonly icon: string;
  readonly subPath: string;
}

type ViewLoadState = 'VALIDATING' | 'READY' | 'FORBIDDEN' | 'ERROR';

const ALL_NAV_ITEMS: readonly SidebarNavItem[] = [
  { key: 'resumen', label: 'Resumen', icon: 'dashboard', subPath: '' },
  { key: 'tareas', label: 'Tareas', icon: 'task_alt', subPath: 'tareas' },
  { key: 'cuadrillas', label: 'Cuadrillas y QR', icon: 'qr_code_2', subPath: 'cuadrillas' },
  { key: 'actas', label: 'Actas y Firmas', icon: 'description', subPath: 'actas' },
  { key: 'evidencias', label: 'Evidencias y Fotos', icon: 'photo_library', subPath: 'evidencias' },
  { key: 'ubicacion', label: 'Ubicación en campo', icon: 'location_on', subPath: 'ubicacion' },
  { key: 'configuracion', label: 'Configuración', icon: 'settings', subPath: 'configuracion' },
];

const PLAN_NAMES: Readonly<Record<string, string>> = {
  LITE: 'Plan Lite',
  PRO: 'Plan Pro',
  PRO_PLUS: 'Plan Pro Plus',
};

const DEFAULT_PUBLIC_INVITE_BASE_URL = 'https://fieldtasker.onrender.com';

const DISALLOWED_LOCAL_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '0.0.0.0',
  '::1',
  '127.0.0.1',
]);

function isLocalOrInvalidInviteUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return true;
    }
    const host = parsed.hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
    return (
      !host ||
      DISALLOWED_LOCAL_HOSTS.has(host) ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.localdomain') ||
      /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      !host.includes('.')
    );
  } catch {
    return true;
  }
}

@Component({
  selector: 'app-project-detail-view',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    PlanUsageBarComponent,
    ActasFileExplorerComponent,
    ProjectTasksSectionComponent,
    ProjectSettingsSectionComponent,
    LeafletLocationMapComponent,
  ],
  templateUrl: './project-detail-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ProjectDetailViewComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly projectsService = inject(ProjectsService);
  private readonly geolocationService = inject(GeolocationService);
  private readonly entitlementsService = inject(EntitlementsService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly navLinks = viewChildren<ElementRef<HTMLAnchorElement>>('navLink');

  protected readonly viewState = signal<ViewLoadState>('VALIDATING');
  protected readonly sidebarIndicatorTop = signal(0);
  protected readonly sidebarIndicatorHeight = signal(0);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly actionFeedback = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  protected readonly profile = signal<AuthProfileResponse | null>(null);
  protected readonly project = signal<ProjectDetail | null>(null);
  protected readonly entitlements = this.entitlementsService.entitlements;
  protected readonly upgradeNotice = this.entitlementsService.upgradeNotice;
  protected readonly activeSection = signal<ProjectSectionKey>('resumen');
  protected readonly sidebarCollapsed = signal(false);
  protected readonly quickActionsOpen = signal(false);
  protected readonly qrModalOpen = signal(false);

  protected readonly qrImageUrl = signal<string | null>(null);
  protected readonly qrError = signal<string | null>(null);
  protected readonly creatingTask = signal(false);
  private activeBlobUrl: string | null = null;
  protected readonly updatingTaskId = signal<string | null>(null);
  protected readonly deletingTaskId = signal<string | null>(null);
  protected readonly formModalTask = signal<ProjectTaskItem | null>(null);
  protected readonly submittingTaskForm = signal(false);
  protected readonly uploadingEvidence = signal(false);
  protected readonly savingSettings = signal(false);
  protected readonly deletingProject = signal(false);
  protected readonly processingMemberId = signal<string | null>(null);
  protected readonly locationTrackingNotice = signal<string | null>(null);
  protected readonly teamLocations = signal<readonly ProjectMemberLocation[]>([]);
  protected readonly loadingTeamLocations = signal(false);
  private reportedLocationProjectId: string | null = null;
  protected readonly selectedActaPdf = signal<{
    readonly code: string;
    readonly title: string;
    readonly clientSignerName: string;
    readonly signedAt: string;
  } | null>(null);

  protected readonly currentRole = computed<UserRole | null>(() => {
    const profileRole = normalizeUserRole(this.profile()?.role);
    if (profileRole) {
      return profileRole;
    }
    return normalizeUserRole(this.authService.getCurrentUser()?.role);
  });

  protected readonly permissions = computed(() => resolveProjectPermissions(this.currentRole()));

  protected readonly visibleNavItems = computed<readonly SidebarNavItem[]>(() => {
    const perms = this.permissions();
    return ALL_NAV_ITEMS.filter((item) => {
      if (item.key === 'resumen') {
        return perms.canViewSummary;
      }
      if (item.key === 'configuracion') {
        return perms.canManageSettings;
      }
      if (item.key === 'cuadrillas') {
        return perms.canViewCrewSection;
      }
      return true;
    });
  });

  protected readonly planLabel = computed(() => {
    const code = this.project()?.tenantContext.planCode ?? this.profile()?.tenant.planCode ?? null;
    if (!code) {
      return null;
    }
    return PLAN_NAMES[code] ?? code;
  });

  protected readonly displayQrCode = computed<string | null>(() => {
    const raw = this.project()?.qrInviteCode;
    if (!raw) {
      return null;
    }
    const clean = raw.replace(/[-\s]+/g, '').toUpperCase();
    return clean.length > 0 ? clean : null;
  });

  protected readonly displayQrJoinUrl = computed<string | null>(() => {
    const current = this.project();
    const backendUrl = current?.qrJoinUrl?.trim() ?? '';
    if (backendUrl && !isLocalOrInvalidInviteUrl(backendUrl)) {
      return backendUrl;
    }
    const code = this.displayQrCode();
    if (!code) {
      return null;
    }
    return `${DEFAULT_PUBLIC_INVITE_BASE_URL}/join?code=${encodeURIComponent(code)}`;
  });

  protected readonly roleDisplayName = computed(() => {
    switch (this.currentRole()) {
      case 'ADMIN':
        return 'Administrador';
      case 'SUPERVISOR':
        return 'Supervisor';
      case 'TECH':
        return 'Técnico';
      default:
        return 'Sin rol';
    }
  });

  protected readonly taskForm = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    description: ['', [Validators.maxLength(1000)]],
    assignedToUserId: [''],
  });

  protected readonly taskResponseForm = this.fb.group({
    formName: ['Reporte de campo', [Validators.required, Validators.maxLength(160)]],
    checklistVerified: [true],
    siteCondition: ['Óptimo', [Validators.required, Validators.maxLength(120)]],
    measurementValue: ['', [Validators.maxLength(120)]],
    notes: ['', [Validators.maxLength(1000)]],
  });

  protected readonly evidenceForm = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(160)]],
    fileName: ['', [Validators.required, Validators.maxLength(255)]],
    mimeType: ['image/webp' as 'image/webp' | 'image/jpeg' | 'image/png' | 'application/pdf'],
    sizeBytes: [245_000, [Validators.required, Validators.min(1)]],
    taskId: [''],
  });

  protected readonly settingsForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(160)]],
    clientName: ['', [Validators.required, Validators.maxLength(160)]],
    description: ['', [Validators.maxLength(1000)]],
    status: ['ACTIVE' as ProjectStatus],
    address: ['', [Validators.maxLength(200)]],
    city: ['', [Validators.maxLength(100)]],
    country: ['Colombia', [Validators.maxLength(100)]],
    referenceNotes: ['', [Validators.maxLength(400)]],
  });

  private loadedProjectId: string | null = null;

  constructor() {
    effect(() => {
      const section = this.activeSection();
      const collapsed = this.sidebarCollapsed();
      const state = this.viewState();
      const links = this.navLinks();
      // Keep dependencies tracked so the active pill tracks resize/collapse/nav changes
      void collapsed;
      if (state === 'READY') {
        queueMicrotask(() => this.measureSidebarIndicator(section, links));
      } else {
        this.sidebarIndicatorHeight.set(0);
      }
    });

    if (typeof window !== 'undefined') {
      const onResize = (): void => {
        if (this.viewState() === 'READY') {
          this.measureSidebarIndicator(this.activeSection(), this.navLinks());
        }
      };
      window.addEventListener('resize', onResize, { passive: true });
      this.destroyRef.onDestroy(() => window.removeEventListener('resize', onResize));
    }

    this.destroyRef.onDestroy(() => this.revokeActiveBlobUrl());

    const navEvents$ = this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      startWith(null),
    );

    combineLatest([this.route.paramMap, navEvents$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params]) => {
        const projectId = (params.get('id') ?? '').trim();
        this.syncActiveSection();

        if (!projectId) {
          this.viewState.set('ERROR');
          this.errorMessage.set('Identificador de proyecto no válido.');
          return;
        }

        if (projectId !== this.loadedProjectId) {
          this.loadedProjectId = projectId;
          this.loadAuthenticatedProject(projectId);
        }
      });
  }

  protected dismissUpgradeNotice(): void {
    this.entitlementsService.dismissUpgradeNotice();
  }

  protected reloadProject(): void {
    const id = this.loadedProjectId ?? this.route.snapshot.paramMap.get('id')?.trim();
    if (id) {
      this.loadAuthenticatedProject(id);
    }
  }

  protected toggleSidebar(): void {
    this.sidebarCollapsed.update((collapsed) => !collapsed);
  }

  protected toggleQuickActions(): void {
    this.quickActionsOpen.update((open) => !open);
  }

  protected closeQuickActions(): void {
    this.quickActionsOpen.set(false);
  }

  protected openQrPanel(): void {
    if (!this.permissions().canManageCrewQr) {
      return;
    }
    this.quickActionsOpen.set(false);
    this.qrModalOpen.set(true);
    setTimeout(() => {
      document.getElementById('qr-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 0);
  }

  protected closeQrPanel(): void {
    this.qrModalOpen.set(false);
  }

  protected navigateToSection(section: ProjectSectionKey): void {
    const current = this.project();
    if (!current) {
      return;
    }
    this.quickActionsOpen.set(false);
    if (section === 'resumen') {
      void this.router.navigate(['/projects', current.id]);
      return;
    }
    void this.router.navigate(['/projects', current.id, section]);
  }

  protected sectionLink(item: SidebarNavItem): string[] {
    const projectId = this.project()?.id ?? this.loadedProjectId ?? '';
    return item.subPath ? ['/projects', projectId, item.subPath] : ['/projects', projectId];
  }

  protected onTasksChanged(): void {
    const current = this.project();
    if (current) {
      this.refreshProjectOnly(current.id);
    }
  }

  protected currentActorUserId(): string | null {
    return this.profile()?.userId ?? this.authService.getCurrentUser()?.userId ?? null;
  }

  protected canUpdateTask(task: ProjectTaskItem): boolean {
    const role = this.currentRole();
    if (role === 'ADMIN' || role === 'SUPERVISOR') {
      return true;
    }
    if (role === 'TECH') {
      const userId = this.profile()?.userId ?? this.authService.getCurrentUser()?.userId;
      return task.assignedToUserId === null || task.assignedToUserId === userId;
    }
    return false;
  }

  protected onTaskStatusChange(task: ProjectTaskItem, nextStatus: string): void {
    const current = this.project();
    if (!current || !this.canUpdateTask(task)) {
      return;
    }
    const status = nextStatus as ProjectTaskStatus;
    this.updatingTaskId.set(task.id);
    this.clearActionBanners();

    this.projectsService
      .updateTaskStatus(current.id, task.id, status)
      .pipe(finalize(() => this.updatingTaskId.set(null)))
      .subscribe({
        next: () => {
          this.actionFeedback.set(`Estado de "${task.title}" actualizado.`);
          this.refreshProjectOnly(current.id);
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible actualizar el estado de la tarea.',
          );
        },
      });
  }

  protected openTaskFormModal(task: ProjectTaskItem): void {
    if (!this.canUpdateTask(task)) {
      return;
    }
    this.clearActionBanners();
    this.taskResponseForm.reset({
      formName: 'Reporte de campo',
      checklistVerified: true,
      siteCondition: 'Óptimo',
      measurementValue: '',
      notes: '',
    });
    this.formModalTask.set(task);
  }

  protected closeTaskFormModal(): void {
    this.formModalTask.set(null);
  }

  protected submitTaskFormResponse(): void {
    const current = this.project();
    const task = this.formModalTask();
    if (!current || !task || !this.canUpdateTask(task) || this.submittingTaskForm()) {
      return;
    }

    this.taskResponseForm.markAllAsTouched();
    if (this.taskResponseForm.invalid) {
      this.actionError.set('Completa los campos requeridos del formulario de campo.');
      return;
    }

    const raw = this.taskResponseForm.getRawValue();
    const answers: Record<string, string | number | boolean> = {
      checklistVerificado: raw.checklistVerified,
      estadoSitio: raw.siteCondition.trim(),
    };
    if (raw.measurementValue.trim()) {
      answers['medicionTecnica'] = raw.measurementValue.trim();
    }

    this.submittingTaskForm.set(true);
    this.clearActionBanners();

    this.projectsService
      .submitTaskFormResponse(current.id, task.id, {
        formName: raw.formName.trim(),
        answers,
        notes: raw.notes.trim() || undefined,
      })
      .pipe(finalize(() => this.submittingTaskForm.set(false)))
      .subscribe({
        next: (response) => {
          this.closeTaskFormModal();
          this.actionFeedback.set(
            `Formulario "${response.formName}" registrado para "${task.title}".`,
          );
          this.refreshProjectOnly(current.id);
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible enviar la respuesta del formulario.',
          );
        },
      });
  }

  protected openEvidenceForTask(task: ProjectTaskItem): void {
    if (!this.canUpdateTask(task)) {
      return;
    }
    this.evidenceForm.patchValue({ taskId: task.id });
    this.navigateToSection('evidencias');
  }

  protected deleteTask(task: ProjectTaskItem): void {
    const current = this.project();
    if (!current || !this.permissions().canDeleteTask || this.deletingTaskId()) {
      return;
    }

    this.deletingTaskId.set(task.id);
    this.clearActionBanners();

    this.projectsService
      .deleteTask(current.id, task.id)
      .pipe(finalize(() => this.deletingTaskId.set(null)))
      .subscribe({
        next: () => {
          this.actionFeedback.set(`Tarea "${task.title}" eliminada.`);
          this.refreshProjectOnly(current.id);
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError ? error.message : 'No fue posible eliminar la tarea.',
          );
        },
      });
  }

  protected submitNewTask(): void {
    const current = this.project();
    if (!current || !this.permissions().canAssignTasks || this.creatingTask()) {
      return;
    }

    this.taskForm.markAllAsTouched();
    if (this.taskForm.invalid) {
      this.actionError.set('Ingresa un título para asignar la tarea.');
      return;
    }

    const raw = this.taskForm.getRawValue();
    this.creatingTask.set(true);
    this.clearActionBanners();

    this.projectsService
      .createTask(current.id, {
        title: raw.title.trim(),
        description: raw.description.trim() || undefined,
        assignedToUserId: raw.assignedToUserId.trim() || undefined,
      })
      .pipe(finalize(() => this.creatingTask.set(false)))
      .subscribe({
        next: (created) => {
          this.taskForm.reset({ title: '', description: '', assignedToUserId: '' });
          this.actionFeedback.set(`Tarea "${created.title}" asignada al proyecto.`);
          this.refreshProjectOnly(current.id);
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError ? error.message : 'No fue posible asignar la tarea.',
          );
        },
      });
  }

  protected onEvidenceFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    const supportedMime =
      file.type === 'image/webp' ||
      file.type === 'image/jpeg' ||
      file.type === 'image/png' ||
      file.type === 'application/pdf'
        ? file.type
        : 'image/webp';

    this.evidenceForm.patchValue({
      fileName: file.name,
      mimeType: supportedMime,
      sizeBytes: Math.max(1, file.size),
      title: this.evidenceForm.controls.title.value || file.name.replace(/\.[^.]+$/, ''),
    });
  }

  protected submitEvidence(): void {
    const current = this.project();
    if (!current || !this.permissions().canUploadEvidence || this.uploadingEvidence()) {
      return;
    }

    this.evidenceForm.markAllAsTouched();
    if (this.evidenceForm.invalid) {
      this.actionError.set('Completa el título y el archivo de la evidencia.');
      return;
    }

    const raw = this.evidenceForm.getRawValue();
    this.uploadingEvidence.set(true);
    this.clearActionBanners();

    this.projectsService
      .uploadEvidence(current.id, {
        title: raw.title.trim(),
        fileName: raw.fileName.trim(),
        mimeType: raw.mimeType,
        sizeBytes: Number(raw.sizeBytes),
        taskId: raw.taskId.trim() || undefined,
      })
      .pipe(finalize(() => this.uploadingEvidence.set(false)))
      .subscribe({
        next: (evidence) => {
          this.evidenceForm.reset({
            title: '',
            fileName: '',
            mimeType: 'image/webp',
            sizeBytes: 245_000,
            taskId: '',
          });
          this.entitlementsService.dismissUpgradeNotice();
          this.actionFeedback.set(`Evidencia "${evidence.title}" cargada correctamente.`);
          this.refreshProjectOnly(current.id);
          this.entitlementsService.refresh(current.id);
        },
        error: (error: unknown) => {
          const notice = this.entitlementsService.handleEntitlementError(error);
          if (notice) {
            return;
          }
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible subir la evidencia.',
          );
        },
      });
  }

  protected downloadQrImage(): void {
    const current = this.project();
    const src = this.qrImageUrl();
    if (!current || !src || typeof document === 'undefined') {
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = src;
    anchor.download = `qr-${this.displayQrCode() ?? current.code}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }

  protected copyQrJoinUrl(): void {
    const url = this.displayQrJoinUrl();
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    void navigator.clipboard.writeText(url).then(() => {
      this.actionFeedback.set('Enlace de invitación copiado al portapapeles.');
    });
  }

  protected openActaPdf(acta: ProjectActaItem): void {
    const current = this.project();
    if (!current) {
      return;
    }
    this.clearActionBanners();
    this.projectsService.getActaPdfMeta(current.id, acta.id).subscribe({
      next: (meta) => {
        this.entitlementsService.dismissUpgradeNotice();
        this.selectedActaPdf.set(meta);
      },
      error: (error: unknown) => {
        const notice = this.entitlementsService.handleEntitlementError(error);
        if (notice) {
          return;
        }
        this.actionError.set(
          error instanceof ApiRequestError
            ? error.message
            : 'No se pudo consultar el documento PDF del acta.',
        );
      },
    });
  }

  protected closeActaPdfPreview(): void {
    this.selectedActaPdf.set(null);
  }

  protected submitProjectSettings(): void {
    const current = this.project();
    if (!current || !this.permissions().canManageSettings || this.savingSettings()) {
      return;
    }

    this.settingsForm.markAllAsTouched();
    if (this.settingsForm.invalid) {
      this.actionError.set('Completa el nombre del proyecto y el cliente.');
      return;
    }

    const raw = this.settingsForm.getRawValue();
    this.savingSettings.set(true);
    this.clearActionBanners();

    this.projectsService
      .updateProjectSettings(current.id, {
        name: raw.name.trim(),
        clientName: raw.clientName.trim(),
        description: raw.description.trim(),
        status: raw.status,
        address: raw.address.trim(),
        city: raw.city.trim(),
        country: raw.country.trim(),
        referenceNotes: raw.referenceNotes.trim(),
      })
      .pipe(finalize(() => this.savingSettings.set(false)))
      .subscribe({
        next: (updated) => {
          this.project.set(updated);
          this.actionFeedback.set('Configuración del proyecto guardada.');
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible actualizar la configuración del proyecto.',
          );
        },
      });
  }

  protected onProjectSettingsUpdated(updated: ProjectDetail): void {
    this.project.set(updated);
    this.patchSettingsForm(updated);
    if (!updated.settings?.teamLocationTrackingEnabled) {
      this.teamLocations.set([]);
    }
  }

  protected loadTeamLocations(projectId?: string): void {
    const targetId = projectId ?? this.project()?.id;
    if (!targetId) {
      return;
    }
    this.loadingTeamLocations.set(true);
    this.projectsService
      .listTeamLocations(targetId)
      .pipe(
        catchError(() => of([] as readonly ProjectMemberLocation[])),
        finalize(() => this.loadingTeamLocations.set(false)),
      )
      .subscribe((locations) => this.teamLocations.set(locations));
  }

  protected deleteCurrentProject(): void {
    const current = this.project();
    if (!current || !this.permissions().canDeleteProject || this.deletingProject()) {
      return;
    }

    this.deletingProject.set(true);
    this.clearActionBanners();

    this.projectsService
      .deleteProject(current.id)
      .pipe(finalize(() => this.deletingProject.set(false)))
      .subscribe({
        next: () => {
          void this.router.navigate(['/projects']);
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible eliminar el proyecto.',
          );
        },
      });
  }

  protected approveMember(member: ProjectPendingMember): void {
    const current = this.project();
    if (!current || !this.permissions().canManageMembers || this.processingMemberId()) {
      return;
    }

    this.processingMemberId.set(member.userId);
    this.clearActionBanners();

    this.projectsService
      .approveProjectMember(current.id, member.userId)
      .pipe(finalize(() => this.processingMemberId.set(null)))
      .subscribe({
        next: () => {
          this.entitlementsService.dismissUpgradeNotice();
          this.actionFeedback.set(`Solicitud de ${member.fullName} aprobada.`);
          this.refreshProjectOnly(current.id);
          this.entitlementsService.refresh(current.id);
        },
        error: (error: unknown) => {
          const notice = this.entitlementsService.handleEntitlementError(error);
          if (notice) {
            return;
          }
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible aprobar la solicitud.',
          );
        },
      });
  }

  protected rejectMember(member: ProjectPendingMember): void {
    const current = this.project();
    if (!current || !this.permissions().canManageMembers || this.processingMemberId()) {
      return;
    }

    this.processingMemberId.set(member.userId);
    this.clearActionBanners();

    this.projectsService
      .rejectProjectMember(current.id, member.userId)
      .pipe(finalize(() => this.processingMemberId.set(null)))
      .subscribe({
        next: () => {
          this.actionFeedback.set(`Solicitud de ${member.fullName} rechazada.`);
          this.refreshProjectOnly(current.id);
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible rechazar la solicitud.',
          );
        },
      });
  }

  protected onMemberRoleChange(
    member: ProjectCrewMember,
    nextRoleRaw: string,
    selectEl?: HTMLSelectElement,
  ): void {
    const current = this.project();
    if (
      !current ||
      !this.permissions().canManageMembers ||
      member.role === 'ADMIN' ||
      this.processingMemberId()
    ) {
      if (selectEl) {
        selectEl.value = member.role;
      }
      return;
    }

    const nextRole = normalizeUserRole(nextRoleRaw);
    if (nextRole !== 'TECH' && nextRole !== 'SUPERVISOR') {
      if (selectEl) {
        selectEl.value = member.role;
      }
      return;
    }

    if (nextRole === member.role) {
      return;
    }

    this.processingMemberId.set(member.userId);
    this.clearActionBanners();

    this.projectsService
      .updateProjectMemberRole(current.id, member.userId, nextRole)
      .pipe(finalize(() => this.processingMemberId.set(null)))
      .subscribe({
        next: () => {
          this.entitlementsService.dismissUpgradeNotice();
          const roleLabel = nextRole === 'SUPERVISOR' ? 'Supervisor' : 'Técnico';
          this.actionFeedback.set(
            `Rol de ${member.fullName} actualizado a ${roleLabel}.`,
          );
          this.refreshProjectOnly(current.id);
          this.entitlementsService.refresh(current.id);
        },
        error: (error: unknown) => {
          if (selectEl) {
            selectEl.value = member.role;
          }
          const notice = this.entitlementsService.handleEntitlementError(error);
          if (notice) {
            return;
          }
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible actualizar el rol del miembro.',
          );
        },
      });
  }

  protected toggleMemberActive(member: ProjectCrewMember): void {
    const current = this.project();
    if (
      !current ||
      !this.permissions().canManageMembers ||
      member.role === 'ADMIN' ||
      this.processingMemberId()
    ) {
      return;
    }

    const nextActive = !member.isActive;
    this.processingMemberId.set(member.userId);
    this.clearActionBanners();

    this.projectsService
      .updateProjectMemberActive(current.id, member.userId, nextActive)
      .pipe(finalize(() => this.processingMemberId.set(null)))
      .subscribe({
        next: () => {
          this.entitlementsService.dismissUpgradeNotice();
          this.actionFeedback.set(
            nextActive
              ? `Se reactivó a ${member.fullName} en este proyecto.`
              : `Se desactivó a ${member.fullName} en este proyecto.`,
          );
          this.refreshProjectOnly(current.id);
          this.entitlementsService.refresh(current.id);
        },
        error: (error: unknown) => {
          const notice = this.entitlementsService.handleEntitlementError(error);
          if (notice) {
            return;
          }
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible actualizar el estado del miembro en este proyecto.',
          );
        },
      });
  }

  protected removeMember(member: ProjectCrewMember): void {
    const current = this.project();
    if (
      !current ||
      !this.permissions().canManageMembers ||
      member.role === 'ADMIN' ||
      this.processingMemberId()
    ) {
      return;
    }

    this.processingMemberId.set(member.userId);
    this.clearActionBanners();

    this.projectsService
      .removeProjectMember(current.id, member.userId)
      .pipe(finalize(() => this.processingMemberId.set(null)))
      .subscribe({
        next: () => {
          this.actionFeedback.set(
            `Se revocó el acceso de ${member.fullName} a este proyecto.`,
          );
          this.refreshProjectOnly(current.id);
          this.entitlementsService.refresh(current.id);
        },
        error: (error: unknown) => {
          this.actionError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible revocar el acceso del miembro.',
          );
        },
      });
  }

  protected formatBytes(sizeBytes: number): string {
    if (sizeBytes < 1024) {
      return `${sizeBytes} B`;
    }
    const kb = sizeBytes / 1024;
    if (kb < 1024) {
      return `${kb.toFixed(0)} KB`;
    }
    return `${(kb / 1024).toFixed(2)} MB`;
  }

  protected memberInitials(fullName: string): string {
    const parts = fullName
      .trim()
      .split(/\s+/)
      .filter((segment) => segment.length > 0);
    if (parts.length === 0) {
      return 'FT';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }

  protected taskStatusLabel(status: ProjectTaskStatus): string {
    switch (status) {
      case 'COMPLETED':
        return 'Completada';
      case 'IN_PROGRESS':
        return 'En progreso';
      case 'PENDING':
        return 'Pendiente';
    }
  }

  private syncActiveSection(): void {
    const childData = this.route.firstChild?.snapshot?.data?.['section'] as
      | ProjectSectionKey
      | undefined;
    const isTech = this.permissions().isTechnician;
    const resolved = childData ?? (isTech ? 'actas' : 'resumen');

    if (
      isTech &&
      (resolved === 'resumen' || resolved === 'cuadrillas' || resolved === 'configuracion')
    ) {
      this.activeSection.set('actas');
      const projectId =
        this.project()?.id ??
        this.loadedProjectId ??
        this.route.snapshot.paramMap.get('id')?.trim();
      if (projectId) {
        void this.router.navigate(['/projects', projectId, 'actas'], { replaceUrl: true });
      }
      return;
    }

    this.activeSection.set(resolved);
  }

  private loadAuthenticatedProject(projectId: string): void {
    if (!this.authService.isSessionActive()) {
      void this.router.navigate(['/auth/login'], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }

    this.viewState.set('VALIDATING');
    this.project.set(null);
    this.errorMessage.set(null);
    this.clearActionBanners();

    forkJoin({
      profile: this.projectsService.getAuthProfile(),
      project: this.projectsService.getProjectDetail(projectId),
      entitlements: this.entitlementsService
        .fetchEntitlements(projectId)
        .pipe(catchError(() => of(null))),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ profile, project }) => {
          const sessionUser = this.authService.getCurrentUser();
          if (
            !sessionUser ||
            profile.tenantId !== project.tenantId ||
            sessionUser.tenantId !== project.tenantId
          ) {
            this.profile.set(profile);
            this.project.set(null);
            this.viewState.set('FORBIDDEN');
            this.errorMessage.set(
              'No perteneces a la empresa propietaria de este proyecto.',
            );
            return;
          }

          this.profile.set(profile);
          this.project.set(project);
          this.syncActiveSection();
          this.setQrImageUrl(this.sanitizeQrImageSource(project.qrDataUrl));
          this.qrError.set(null);
          this.patchSettingsForm(project);
          this.viewState.set('READY');
          this.handleAutomaticLocationTracking(project, profile.role);
        },
        error: (error: unknown) => {
          this.project.set(null);
          if (error instanceof ApiRequestError && error.statusCode === 403) {
            this.viewState.set('FORBIDDEN');
            this.errorMessage.set(error.message);
            return;
          }
          this.viewState.set('ERROR');
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudo cargar el detalle del proyecto.',
          );
        },
      });
  }

  private refreshProjectOnly(projectId: string): void {
    this.projectsService
      .getProjectDetail(projectId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.project.set(updated);
          this.setQrImageUrl(this.sanitizeQrImageSource(updated.qrDataUrl));
          this.patchSettingsForm(updated);
        },
      });
  }

  private patchSettingsForm(project: ProjectDetail): void {
    this.settingsForm.patchValue({
      name: project.name,
      clientName: project.clientName,
      description: project.description,
      status: project.status,
      address: project.location.address,
      city: project.location.city,
      country: project.location.country,
      referenceNotes: project.location.referenceNotes,
    });
  }

  private sanitizeQrImageSource(raw: string | null | undefined): string | null {
    if (typeof raw !== 'string') {
      return null;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      return null;
    }
    if (trimmed.startsWith('data:image/') || trimmed.startsWith('blob:')) {
      return trimmed;
    }
    return null;
  }

  private setQrImageUrl(nextUrl: string | null): void {
    if (this.activeBlobUrl && this.activeBlobUrl !== nextUrl) {
      this.revokeActiveBlobUrl();
    }
    if (nextUrl?.startsWith('blob:')) {
      this.activeBlobUrl = nextUrl;
    }
    this.qrImageUrl.set(nextUrl);
  }

  private revokeActiveBlobUrl(): void {
    if (this.activeBlobUrl && typeof URL !== 'undefined') {
      URL.revokeObjectURL(this.activeBlobUrl);
      this.activeBlobUrl = null;
    }
  }

  private clearActionBanners(): void {
    this.actionFeedback.set(null);
    this.actionError.set(null);
  }

  private handleAutomaticLocationTracking(project: ProjectDetail, role: UserRole): void {
    this.locationTrackingNotice.set(null);
    if (!project.settings?.teamLocationTrackingEnabled) {
      this.reportedLocationProjectId = null;
      this.teamLocations.set([]);
      return;
    }

    if ((role === 'ADMIN' || role === 'SUPERVISOR') && this.activeSection() === 'ubicacion') {
      this.loadTeamLocations(project.id);
    }

    if (
      (role === 'TECH' || role === 'SUPERVISOR') &&
      this.reportedLocationProjectId !== project.id
    ) {
      this.reportedLocationProjectId = project.id;
      void this.geolocationService
        .getCurrentPosition()
        .then((coords) => {
          this.projectsService
            .reportMyLocation(project.id, coords)
            .pipe(catchError(() => of(null)))
            .subscribe();
        })
        .catch((error: unknown) => {
          this.locationTrackingNotice.set(
            error instanceof GeolocationRequestError
              ? 'No se pudo compartir tu ubicación automáticamente. Puedes seguir usando tus tareas con normalidad.'
              : 'Permiso de ubicación no disponible. Puedes continuar trabajando en tus tareas.',
          );
        });
    }
  }

  private measureSidebarIndicator(
    section: ProjectSectionKey,
    links: readonly ElementRef<HTMLAnchorElement>[],
  ): void {
    const activeEl = links.find(
      (link) => link.nativeElement.getAttribute('data-section') === section,
    )?.nativeElement;
    if (!activeEl || activeEl.offsetHeight === 0) {
      this.sidebarIndicatorHeight.set(0);
      return;
    }
    this.sidebarIndicatorTop.set(activeEl.offsetTop);
    this.sidebarIndicatorHeight.set(activeEl.offsetHeight);
  }
}
