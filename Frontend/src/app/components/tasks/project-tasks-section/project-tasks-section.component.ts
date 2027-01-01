import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { ApiRequestError, UserRole } from '../../../core/models/auth.model';
import {
  BulkCreateProjectTasksResponse,
  ProjectCrewMember,
  ProjectTaskItem,
  ProjectTaskStatus,
  TaskPriority,
} from '../../../models/project-detail.model';
import type { StoragePolicySettings } from '../../../models/storage-settings.model';
import { ProjectsService } from '../../../services/projects.service';
import { TaskBulkGridComponent } from '../task-bulk-grid/task-bulk-grid.component';
import { TaskEvidenceSubmissionModalComponent } from '../task-evidence-submission-modal/task-evidence-submission-modal.component';
import { TaskFormBuilderModalComponent } from '../task-form-builder-modal/task-form-builder-modal.component';

@Component({
  selector: 'app-project-tasks-section',
  imports: [
    FormsModule,
    TaskFormBuilderModalComponent,
    TaskBulkGridComponent,
    TaskEvidenceSubmissionModalComponent,
  ],
  templateUrl: './project-tasks-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ProjectTasksSectionComponent {
  private readonly projectsService = inject(ProjectsService);

  readonly projectId = input.required<string>();
  readonly initialTasks = input<readonly ProjectTaskItem[]>([]);
  readonly assignableUsers = input<readonly ProjectCrewMember[]>([]);
  readonly currentUserId = input<string | null>(null);
  readonly currentRole = input<UserRole | null>(null);
  readonly canManageTasks = input<boolean>(false);
  readonly storagePolicy = input<StoragePolicySettings | undefined>(undefined);

  readonly tasksChanged = output<void>();

  protected readonly searchFilter = signal('');
  protected readonly statusFilter = signal<'' | ProjectTaskStatus>('');
  protected readonly assigneeFilter = signal('');

  protected readonly filteredTasks = signal<readonly ProjectTaskItem[] | null>(null);
  protected readonly loadingFilter = signal(false);
  protected readonly feedback = signal<string | null>(null);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly updatingTaskId = signal<string | null>(null);
  protected readonly deletingTaskId = signal<string | null>(null);

  protected readonly builderOpen = signal(false);
  protected readonly bulkModalOpen = signal(false);
  protected readonly editingTask = signal<ProjectTaskItem | null>(null);
  protected readonly submissionTask = signal<ProjectTaskItem | null>(null);

  protected readonly hasActiveFilters = computed(
    () =>
      Boolean(this.searchFilter().trim()) ||
      Boolean(this.statusFilter()) ||
      Boolean(this.assigneeFilter().trim()),
  );

  protected readonly displayedTasks = computed<readonly ProjectTaskItem[]>(() => {
    const filtered = this.filteredTasks();
    return filtered !== null ? filtered : this.initialTasks();
  });

  constructor() {
    effect(() => {
      // Keep filtered view reset when switching projects
      void this.projectId();
      this.filteredTasks.set(null);
      this.searchFilter.set('');
      this.statusFilter.set('');
      this.assigneeFilter.set('');
    });
  }

  protected openCreateModal(): void {
    if (!this.canManageTasks()) {
      return;
    }
    this.clearBanners();
    this.bulkModalOpen.set(false);
    this.editingTask.set(null);
    this.builderOpen.set(true);
  }

  protected openBulkModal(): void {
    if (!this.canManageTasks()) {
      return;
    }
    this.clearBanners();
    this.builderOpen.set(false);
    this.editingTask.set(null);
    this.bulkModalOpen.set(true);
  }

  protected closeBulkModal(): void {
    this.bulkModalOpen.set(false);
  }

  protected switchToBulkMode(): void {
    this.builderOpen.set(false);
    this.editingTask.set(null);
    this.bulkModalOpen.set(true);
  }

  protected switchToIndividualMode(): void {
    this.bulkModalOpen.set(false);
    this.editingTask.set(null);
    this.builderOpen.set(true);
  }

  protected onBulkTasksSaved(response: BulkCreateProjectTasksResponse): void {
    this.closeBulkModal();
    this.feedback.set(
      response.errorCount > 0
        ? `Se crearon ${response.createdCount} tarea(s) (${response.errorCount} omitida(s)).`
        : `Se crearon ${response.createdCount} tarea(s) en lote correctamente.`,
    );
    if (this.hasActiveFilters()) {
      this.applyFilters();
    }
    this.tasksChanged.emit();
  }

  protected openEditModal(task: ProjectTaskItem): void {
    if (!this.canManageTasks()) {
      return;
    }
    this.clearBanners();
    this.editingTask.set(task);
    this.builderOpen.set(true);
  }

  protected closeBuilderModal(): void {
    this.builderOpen.set(false);
    this.editingTask.set(null);
  }

  protected onTaskSaved(saved: ProjectTaskItem): void {
    const wasEdit = this.editingTask() !== null;
    this.closeBuilderModal();
    this.feedback.set(
      wasEdit
        ? `Tarea "${saved.title}" actualizada correctamente.`
        : `Tarea "${saved.title}" creada correctamente.`,
    );
    if (this.hasActiveFilters()) {
      this.applyFilters();
    }
    this.tasksChanged.emit();
  }

  protected openSubmissionModal(task: ProjectTaskItem): void {
    this.clearBanners();
    this.submissionTask.set(task);
  }

  protected closeSubmissionModal(): void {
    this.submissionTask.set(null);
  }

  protected onEvidenceSubmitted(): void {
    this.feedback.set('Evidencia registrada correctamente.');
    if (this.hasActiveFilters()) {
      this.applyFilters();
    }
    this.tasksChanged.emit();
  }

  protected applyFilters(): void {
    if (!this.hasActiveFilters()) {
      this.filteredTasks.set(null);
      return;
    }

    this.loadingFilter.set(true);
    this.clearBanners();
    this.projectsService
      .listProjectTasks(this.projectId(), {
        status: this.statusFilter() || undefined,
        assignedToUserId: this.assigneeFilter().trim() || undefined,
        search: this.searchFilter().trim() || undefined,
      })
      .pipe(finalize(() => this.loadingFilter.set(false)))
      .subscribe({
        next: (tasks) => {
          this.filteredTasks.set(tasks);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible filtrar las tareas.',
          );
        },
      });
  }

  protected clearFilters(): void {
    this.searchFilter.set('');
    this.statusFilter.set('');
    this.assigneeFilter.set('');
    this.filteredTasks.set(null);
  }

  protected canRespondToTask(task: ProjectTaskItem): boolean {
    const role = this.currentRole();
    if (role === 'ADMIN' || role === 'SUPERVISOR') {
      return true;
    }
    if (role === 'TECH') {
      const uid = this.currentUserId();
      return task.assignedToUserId === null || task.assignedToUserId === uid;
    }
    return false;
  }

  protected onStatusChange(task: ProjectTaskItem, nextStatus: string): void {
    if (!this.canRespondToTask(task)) {
      return;
    }
    this.updatingTaskId.set(task.id);
    this.clearBanners();

    this.projectsService
      .updateTaskStatus(this.projectId(), task.id, nextStatus as ProjectTaskStatus)
      .pipe(finalize(() => this.updatingTaskId.set(null)))
      .subscribe({
        next: () => {
          this.feedback.set(`Estado de "${task.title}" actualizado.`);
          if (this.hasActiveFilters()) {
            this.applyFilters();
          }
          this.tasksChanged.emit();
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible actualizar el estado de la tarea.',
          );
        },
      });
  }

  protected deleteTask(task: ProjectTaskItem): void {
    if (!this.canManageTasks() || this.deletingTaskId()) {
      return;
    }
    this.deletingTaskId.set(task.id);
    this.clearBanners();

    this.projectsService
      .deleteTask(this.projectId(), task.id)
      .pipe(finalize(() => this.deletingTaskId.set(null)))
      .subscribe({
        next: () => {
          this.feedback.set(`Tarea "${task.title}" eliminada.`);
          if (this.hasActiveFilters()) {
            this.applyFilters();
          }
          this.tasksChanged.emit();
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible eliminar la tarea.',
          );
        },
      });
  }

  protected statusLabel(status: ProjectTaskStatus): string {
    switch (status) {
      case 'PENDING':
        return 'Pendiente';
      case 'IN_PROGRESS':
        return 'En progreso';
      case 'COMPLETED':
        return 'Completada';
    }
  }

  protected priorityLabel(priority: TaskPriority | undefined): string {
    switch (priority) {
      case 'LOW':
        return 'Baja';
      case 'HIGH':
        return 'Alta';
      case 'URGENT':
        return 'Urgente';
      default:
        return 'Media';
    }
  }

  protected priorityBadgeClass(priority: TaskPriority | undefined): string {
    switch (priority) {
      case 'URGENT':
        return 'border-red-500/60 bg-red-500/15 text-red-300';
      case 'HIGH':
        return 'border-amber-500/60 bg-amber-500/15 text-amber-300';
      case 'LOW':
        return 'border-surface-variant bg-surface-container-low text-ft-muted';
      default:
        return 'border-ft-info/50 bg-ft-info/15 text-secondary';
    }
  }

  protected roleLabel(role: UserRole | null | undefined): string {
    switch (role) {
      case 'ADMIN':
        return 'Admin';
      case 'SUPERVISOR':
        return 'Supervisor';
      case 'TECH':
        return 'Técnico';
      default:
        return '';
    }
  }

  protected initials(fullName: string | null | undefined): string {
    if (!fullName) {
      return '?';
    }
    const parts = fullName
      .trim()
      .split(/\s+/)
      .filter((s) => s.length > 0);
    if (parts.length === 0) {
      return 'FT';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }

  private clearBanners(): void {
    this.feedback.set(null);
    this.errorMessage.set(null);
  }
}
