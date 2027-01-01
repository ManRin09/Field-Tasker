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
  ProjectCrewMember,
  ProjectSettingsConfig,
  ProjectTaskItem,
  ProjectTaskStatus,
  TaskFormFieldPayload,
  TaskFormFieldType,
  TaskPriority,
} from '../../../models/project-detail.model';
import type { StoragePolicySettings } from '../../../models/storage-settings.model';
import { ProjectsService } from '../../../services/projects.service';

export interface EditableFormField {
  readonly id: string;
  label: string;
  description: string;
  required: boolean;
  type: TaskFormFieldType;
  dateMode: 'manual' | 'auto';
  multiline: boolean;
  options: string[];
  multiple: boolean;
  maxFiles: number;
}

interface FieldTypeOption {
  readonly value: TaskFormFieldType;
  readonly label: string;
  readonly icon: string;
}

const FIELD_TYPE_OPTIONS: readonly FieldTypeOption[] = [
  { value: 'DATE', label: 'Fecha (YYYY-MM-DD)', icon: 'calendar_today' },
  { value: 'TIME', label: 'Hora (HH:mm)', icon: 'schedule' },
  { value: 'TEXT', label: 'Texto', icon: 'notes' },
  { value: 'INTEGER', label: 'Número entero', icon: 'pin' },
  { value: 'DECIMAL', label: 'Número decimal', icon: 'calculate' },
  { value: 'SINGLE_SELECT', label: 'Selección única', icon: 'radio_button_checked' },
  { value: 'MULTI_SELECT', label: 'Selección múltiple', icon: 'check_box' },
  { value: 'PHOTO', label: 'Foto (.jpg, .jpeg, .png, .webp)', icon: 'photo_camera' },
  { value: 'FILE', label: 'Archivo (cualquier tipo)', icon: 'attach_file' },
];

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

@Component({
  selector: 'app-task-form-builder-modal',
  imports: [FormsModule],
  templateUrl: './task-form-builder-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class TaskFormBuilderModalComponent {
  private readonly projectsService = inject(ProjectsService);

  readonly projectId = input.required<string>();
  readonly assignableUsers = input<readonly ProjectCrewMember[]>([]);
  readonly task = input<ProjectTaskItem | null>(null);
  readonly storagePolicy = input<StoragePolicySettings | undefined>(undefined);
  readonly projectSettings = input<ProjectSettingsConfig | undefined>(undefined);

  protected readonly activePhotoLimitMb = computed<number | null>(() => {
    const tenantLimit =
      this.storagePolicy()?.perFileLimitEnabled && this.storagePolicy()?.perFileMaxSizeMb
        ? this.storagePolicy()!.perFileMaxSizeMb!
        : null;
    const projectLimit =
      this.projectSettings()?.photoLimitEnabled && this.projectSettings()?.photoMaxSizeMb
        ? this.projectSettings()!.photoMaxSizeMb!
        : null;
    if (tenantLimit !== null && projectLimit !== null) {
      return Math.min(tenantLimit, projectLimit);
    }
    return tenantLimit ?? projectLimit;
  });

  protected readonly activeFileLimitMb = computed<number | null>(() => {
    const tenantLimit =
      this.storagePolicy()?.perFileLimitEnabled && this.storagePolicy()?.perFileMaxSizeMb
        ? this.storagePolicy()!.perFileMaxSizeMb!
        : null;
    const projectLimit =
      this.projectSettings()?.fileLimitEnabled && this.projectSettings()?.fileMaxSizeMb
        ? this.projectSettings()!.fileMaxSizeMb!
        : null;
    if (tenantLimit !== null && projectLimit !== null) {
      return Math.min(tenantLimit, projectLimit);
    }
    return tenantLimit ?? projectLimit;
  });

  readonly closed = output<void>();
  readonly saved = output<ProjectTaskItem>();

  protected readonly fieldTypeOptions = FIELD_TYPE_OPTIONS;
  protected readonly isEditMode = computed(() => this.task() !== null);

  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly priority = signal<TaskPriority>('MEDIUM');
  protected readonly status = signal<ProjectTaskStatus>('PENDING');
  protected readonly dueDate = signal('');
  protected readonly assignedToUserId = signal('');
  protected readonly fields = signal<EditableFormField[]>([]);

  protected readonly saving = signal(false);
  protected readonly validationError = signal<string | null>(null);

  protected readonly selectedAssignee = computed<ProjectCrewMember | null>(() => {
    const userId = this.assignedToUserId().trim();
    if (!userId) {
      return null;
    }
    return this.assignableUsers().find((u) => u.userId === userId) ?? null;
  });

  protected readonly inactiveCurrentAssignee = computed<{
    readonly userId: string;
    readonly fullName: string;
  } | null>(() => {
    const currentTask = this.task();
    if (!currentTask?.assignedToUserId) {
      return null;
    }
    const isAssignable = this.assignableUsers().some(
      (u) => u.userId === currentTask.assignedToUserId,
    );
    if (isAssignable) {
      return null;
    }
    return {
      userId: currentTask.assignedToUserId,
      fullName: currentTask.assignedToName?.trim() || 'Usuario inactivo',
    };
  });

  constructor() {
    effect(() => {
      const currentTask = this.task();
      this.validationError.set(null);
      if (currentTask) {
        this.title.set(currentTask.title);
        this.description.set(currentTask.description ?? '');
        this.priority.set(currentTask.priority ?? 'MEDIUM');
        this.status.set(currentTask.status);
        this.dueDate.set(currentTask.dueDate ?? '');
        this.assignedToUserId.set(currentTask.assignedToUserId ?? '');
        const mappedFields: EditableFormField[] = (currentTask.fields ?? []).map((f) => ({
          id: f.id,
          label: f.label,
          description: f.description ?? '',
          required: f.required,
          type: f.type,
          dateMode: f.config?.dateMode === 'auto' ? 'auto' : 'manual',
          multiline: f.config?.multiline === true,
          options: f.config?.options ? [...f.config.options] : ['Opción 1', 'Opción 2'],
          multiple: f.config?.multiple === true,
          maxFiles: f.config?.maxFiles ?? (f.config?.multiple ? 5 : 1),
        }));
        this.fields.set(mappedFields);
      } else {
        this.title.set('');
        this.description.set('');
        this.priority.set('MEDIUM');
        this.status.set('PENDING');
        this.dueDate.set('');
        this.assignedToUserId.set('');
        this.fields.set([]);
      }
    });
  }

  protected addField(): void {
    const next: EditableFormField = {
      id: generateUuid(),
      label: '',
      description: '',
      required: false,
      type: 'TEXT',
      dateMode: 'manual',
      multiline: false,
      options: ['Opción 1', 'Opción 2'],
      multiple: false,
      maxFiles: 1,
    };
    this.fields.update((list) => [...list, next]);
  }

  protected removeField(index: number): void {
    this.fields.update((list) => list.filter((_, i) => i !== index));
  }

  protected moveFieldUp(index: number): void {
    if (index <= 0) {
      return;
    }
    this.fields.update((list) => {
      const copy = [...list];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  }

  protected moveFieldDown(index: number): void {
    this.fields.update((list) => {
      if (index >= list.length - 1) {
        return list;
      }
      const copy = [...list];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  }

  protected onFieldTypeChange(index: number, nextType: string): void {
    const validType = nextType as TaskFormFieldType;
    this.fields.update((list) =>
      list.map((item, i) => {
        if (i !== index) {
          return item;
        }
        return {
          ...item,
          type: validType,
          options:
            (validType === 'SINGLE_SELECT' || validType === 'MULTI_SELECT') &&
            item.options.length < 2
              ? ['Opción 1', 'Opción 2']
              : item.options,
        };
      }),
    );
  }

  protected updateFieldProp<K extends keyof EditableFormField>(
    index: number,
    key: K,
    value: EditableFormField[K],
  ): void {
    this.fields.update((list) =>
      list.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    );
  }

  protected addOption(fieldIndex: number): void {
    this.fields.update((list) =>
      list.map((item, i) =>
        i === fieldIndex
          ? { ...item, options: [...item.options, `Opción ${item.options.length + 1}`] }
          : item,
      ),
    );
  }

  protected updateOption(fieldIndex: number, optionIndex: number, value: string): void {
    this.fields.update((list) =>
      list.map((item, i) => {
        if (i !== fieldIndex) {
          return item;
        }
        const nextOptions = item.options.map((opt, oi) => (oi === optionIndex ? value : opt));
        return { ...item, options: nextOptions };
      }),
    );
  }

  protected removeOption(fieldIndex: number, optionIndex: number): void {
    this.fields.update((list) =>
      list.map((item, i) => {
        if (i !== fieldIndex) {
          return item;
        }
        return {
          ...item,
          options: item.options.filter((_, oi) => oi !== optionIndex),
        };
      }),
    );
  }

  protected roleLabel(role: UserRole): string {
    switch (role) {
      case 'ADMIN':
        return 'Admin';
      case 'SUPERVISOR':
        return 'Supervisor';
      case 'TECH':
        return 'Técnico';
    }
  }

  protected initials(fullName: string): string {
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

  protected countValidOptions(options: readonly string[]): number {
    const seen = new Set<string>();
    for (const opt of options) {
      const clean = opt.trim().toLowerCase();
      if (clean) {
        seen.add(clean);
      }
    }
    return seen.size;
  }

  protected save(): void {
    if (this.saving()) {
      return;
    }

    const cleanTitle = this.title().trim();
    if (!cleanTitle) {
      this.validationError.set('El título de la tarea es obligatorio.');
      return;
    }

    const currentFields = this.fields();
    const fieldPayloads: TaskFormFieldPayload[] = [];

    for (let i = 0; i < currentFields.length; i++) {
      const f = currentFields[i];
      const cleanLabel = f.label.trim();
      if (!cleanLabel) {
        this.validationError.set(`La pregunta #${i + 1} debe tener un texto obligatorio.`);
        return;
      }

      if (f.type === 'SINGLE_SELECT' || f.type === 'MULTI_SELECT') {
        const cleanedOptions: string[] = [];
        const seen = new Set<string>();
        for (const opt of f.options) {
          const trimmed = opt.trim();
          if (trimmed && !seen.has(trimmed.toLowerCase())) {
            seen.add(trimmed.toLowerCase());
            cleanedOptions.push(trimmed);
          }
        }
        if (cleanedOptions.length < 2) {
          this.validationError.set(
            `La pregunta "${cleanLabel}" debe tener al menos 2 opciones distintas.`,
          );
          return;
        }
        fieldPayloads.push({
          id: f.id,
          label: cleanLabel,
          description: f.description.trim(),
          required: f.required,
          order: i,
          type: f.type,
          config: { options: cleanedOptions },
        });
      } else if (f.type === 'DATE') {
        fieldPayloads.push({
          id: f.id,
          label: cleanLabel,
          description: f.description.trim(),
          required: f.required,
          order: i,
          type: f.type,
          config: { dateMode: f.dateMode },
        });
      } else if (f.type === 'TEXT') {
        fieldPayloads.push({
          id: f.id,
          label: cleanLabel,
          description: f.description.trim(),
          required: f.required,
          order: i,
          type: f.type,
          config: { multiline: f.multiline },
        });
      } else if (f.type === 'PHOTO' || f.type === 'FILE') {
        const maxFiles = Math.max(1, Math.min(10, Math.round(Number(f.maxFiles) || 1)));
        fieldPayloads.push({
          id: f.id,
          label: cleanLabel,
          description: f.description.trim(),
          required: f.required,
          order: i,
          type: f.type,
          config: {
            multiple: f.multiple,
            maxFiles: f.multiple ? maxFiles : 1,
          },
        });
      } else {
        fieldPayloads.push({
          id: f.id,
          label: cleanLabel,
          description: f.description.trim(),
          required: f.required,
          order: i,
          type: f.type,
          config: {},
        });
      }
    }

    this.validationError.set(null);
    this.saving.set(true);

    const existing = this.task();
    const assigneeId = this.assignedToUserId().trim() || null;
    const dueDateValue = this.dueDate().trim() || null;

    const request$ = existing
      ? this.projectsService.updateTask(existing.id, {
          title: cleanTitle,
          description: this.description().trim(),
          priority: this.priority(),
          status: this.status(),
          dueDate: dueDateValue,
          assignedToUserId: assigneeId,
          fields: fieldPayloads,
        })
      : this.projectsService.createTask(this.projectId(), {
          title: cleanTitle,
          description: this.description().trim(),
          priority: this.priority(),
          status: this.status(),
          dueDate: dueDateValue,
          assignedToUserId: assigneeId,
          clientGeneratedId: generateUuid(),
          fields: fieldPayloads,
        });

    request$.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (savedTask) => {
        this.saved.emit(savedTask);
      },
      error: (error: unknown) => {
        this.validationError.set(
          error instanceof ApiRequestError
            ? error.message
            : 'No fue posible guardar la tarea. Revisa los campos e intenta de nuevo.',
        );
      },
    });
  }
}
