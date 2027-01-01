import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { finalize } from 'rxjs';
import { ApiRequestError, UserRole } from '../../../core/models/auth.model';
import type {
  BulkCreateProjectTasksResponse,
  CreateProjectTaskPayload,
  ProjectCrewMember,
  TaskFormFieldPayload,
  TaskFormFieldType,
  TaskPriority,
} from '../../../models/project-detail.model';
import type { StoragePolicySettings } from '../../../models/storage-settings.model';
import { ProjectsService } from '../../../services/projects.service';
import {
  parseOptionsText,
  parseSpreadsheetRows,
} from './task-bulk-paste.util';

export interface BulkTaskGridRow {
  readonly rowKey: string;
  readonly clientGeneratedId: string;
  readonly title: string;
  readonly assignedToUserId: string;
  readonly priority: TaskPriority;
  readonly dueDate: string;
  readonly questionLabel: string;
  readonly questionType: TaskFormFieldType | '';
  readonly dateMode: 'manual' | 'auto';
  readonly multiline: boolean;
  readonly optionsText: string;
  readonly required: boolean;
  readonly serverError: string | null;
}

export interface BulkRowValidation {
  readonly titleInvalid: boolean;
  readonly assigneeInvalid: boolean;
  readonly dueDateInvalid: boolean;
  readonly questionLabelInvalid: boolean;
  readonly questionTypeInvalid: boolean;
  readonly optionsInvalid: boolean;
  readonly errors: readonly string[];
  readonly isValid: boolean;
}

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const FIELD_TYPE_OPTIONS: readonly {
  readonly value: TaskFormFieldType;
  readonly label: string;
}[] = [
  { value: 'DATE', label: 'DATE — Fecha (manual/auto)' },
  { value: 'TIME', label: 'TIME — Hora (HH:mm)' },
  { value: 'TEXT', label: 'TEXT — Texto' },
  { value: 'INTEGER', label: 'INTEGER — Número entero' },
  { value: 'DECIMAL', label: 'DECIMAL — Número decimal' },
  { value: 'SINGLE_SELECT', label: 'SINGLE_SELECT — Selección única' },
  { value: 'MULTI_SELECT', label: 'MULTI_SELECT — Selección múltiple' },
  { value: 'PHOTO', label: 'PHOTO — Foto (.jpg/.jpeg/.png/.webp)' },
  { value: 'FILE', label: 'FILE — Archivo (cualquier tipo)' },
];

const PRIORITY_OPTIONS: readonly {
  readonly value: TaskPriority;
  readonly label: string;
}[] = [
  { value: 'LOW', label: 'Baja' },
  { value: 'MEDIUM', label: 'Media' },
  { value: 'HIGH', label: 'Alta' },
  { value: 'URGENT', label: 'Urgente' },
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

function isValidIsoDateOnly(value: string): boolean {
  if (!DATE_ONLY_REGEX.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function createEmptyRow(): BulkTaskGridRow {
  return {
    rowKey: generateUuid(),
    clientGeneratedId: generateUuid(),
    title: '',
    assignedToUserId: '',
    priority: 'MEDIUM',
    dueDate: '',
    questionLabel: '',
    questionType: 'PHOTO',
    dateMode: 'manual',
    multiline: false,
    optionsText: '',
    required: true,
    serverError: null,
  };
}

@Component({
  selector: 'app-task-bulk-grid',
  templateUrl: './task-bulk-grid.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class TaskBulkGridComponent {
  private readonly projectsService = inject(ProjectsService);

  readonly projectId = input.required<string>();
  readonly assignableUsers = input<readonly ProjectCrewMember[]>([]);
  readonly storagePolicy = input<StoragePolicySettings | undefined>(undefined);

  readonly closed = output<void>();
  readonly saved = output<BulkCreateProjectTasksResponse>();
  readonly switchToIndividual = output<void>();

  protected readonly fieldTypeOptions = FIELD_TYPE_OPTIONS;
  protected readonly priorityOptions = PRIORITY_OPTIONS;

  protected readonly rows = signal<readonly BulkTaskGridRow[]>([createEmptyRow()]);
  protected readonly pastePanelOpen = signal(false);
  protected readonly pasteText = signal('');
  protected readonly skipInvalidConfirmed = signal(false);
  protected readonly saving = signal(false);
  protected readonly errorBanner = signal<string | null>(null);
  protected readonly infoBanner = signal<string | null>(null);

  // Quick options editor modal/drawer state for SINGLE_SELECT / MULTI_SELECT
  protected readonly optionsEditorRowKey = signal<string | null>(null);
  protected readonly optionsEditorItems = signal<string[]>([]);

  protected readonly activePerFileLimitMb = computed<number | null>(() => {
    const policy = this.storagePolicy();
    if (policy?.perFileLimitEnabled && policy.perFileMaxSizeMb && policy.perFileMaxSizeMb > 0) {
      return policy.perFileMaxSizeMb;
    }
    return null;
  });

  protected readonly validations = computed<readonly BulkRowValidation[]>(() => {
    return this.rows().map((row) => this.validateRow(row));
  });

  protected readonly validCount = computed(
    () => this.validations().filter((v) => v.isValid).length,
  );

  protected readonly errorCount = computed(
    () => this.validations().filter((v) => !v.isValid).length,
  );

  protected readonly canSubmit = computed(() => {
    const total = this.rows().length;
    const valid = this.validCount();
    const errors = this.errorCount();
    if (total === 0 || valid === 0 || this.saving()) {
      return false;
    }
    if (errors > 0) {
      return this.skipInvalidConfirmed();
    }
    return true;
  });

  protected readonly optionsEditorRow = computed<BulkTaskGridRow | null>(() => {
    const key = this.optionsEditorRowKey();
    if (!key) {
      return null;
    }
    return this.rows().find((r) => r.rowKey === key) ?? null;
  });

  protected addRow(): void {
    this.rows.update((list) => [...list, createEmptyRow()]);
    this.clearBanners();
  }

  protected duplicateRow(index: number): void {
    this.rows.update((list) => {
      const target = list[index];
      if (!target) {
        return list;
      }
      const copy: BulkTaskGridRow = {
        ...target,
        rowKey: generateUuid(),
        clientGeneratedId: generateUuid(),
        serverError: null,
      };
      const next = [...list];
      next.splice(index + 1, 0, copy);
      return next;
    });
    this.clearBanners();
  }

  protected removeRow(index: number): void {
    this.rows.update((list) => list.filter((_, i) => i !== index));
    if (this.errorCount() === 0) {
      this.skipInvalidConfirmed.set(false);
    }
    this.clearBanners();
  }

  protected updateRow<K extends keyof BulkTaskGridRow>(
    index: number,
    key: K,
    value: BulkTaskGridRow[K],
  ): void {
    this.rows.update((list) =>
      list.map((row, i) =>
        i === index ? { ...row, [key]: value, serverError: null } : row,
      ),
    );
    this.errorBanner.set(null);
  }

  protected onTypeChange(index: number, rawType: string): void {
    const nextType = (rawType || '') as TaskFormFieldType | '';
    this.rows.update((list) =>
      list.map((row, i) => {
        if (i !== index) {
          return row;
        }
        return {
          ...row,
          questionType: nextType,
          optionsText:
            (nextType === 'SINGLE_SELECT' || nextType === 'MULTI_SELECT') &&
            !row.optionsText.trim()
              ? 'Opción 1, Opción 2'
              : row.optionsText,
          serverError: null,
        };
      }),
    );
  }

  protected togglePastePanel(): void {
    this.pastePanelOpen.update((open) => !open);
  }

  protected applyPasteText(): void {
    const raw = this.pasteText();
    const parsed = parseSpreadsheetRows(raw, this.assignableUsers());
    if (parsed.length === 0) {
      this.errorBanner.set(
        'No se detectaron filas válidas para importar. Pega filas copiadas de Excel o CSV.',
      );
      return;
    }

    const importedRows: BulkTaskGridRow[] = parsed.map((draft) => ({
      rowKey: generateUuid(),
      clientGeneratedId: generateUuid(),
      title: draft.title,
      assignedToUserId: draft.assignedToUserId,
      priority: draft.priority,
      dueDate: draft.dueDate,
      questionLabel: draft.questionLabel,
      questionType: draft.questionType,
      dateMode: draft.dateMode,
      multiline: draft.multiline,
      optionsText: draft.optionsText,
      required: draft.required,
      serverError: draft.unmatchedAssigneeRaw
        ? `No se encontró el usuario "${draft.unmatchedAssigneeRaw}" en este proyecto. Selecciónalo en la lista.`
        : null,
    }));

    // Replace sole blank starter row if user hasn't typed anything yet
    const current = this.rows();
    const isSingleBlankRow =
      current.length === 1 &&
      !current[0].title.trim() &&
      !current[0].assignedToUserId &&
      !current[0].questionLabel.trim();

    this.rows.set(isSingleBlankRow ? importedRows : [...current, ...importedRows]);
    this.pasteText.set('');
    this.pastePanelOpen.set(false);
    this.skipInvalidConfirmed.set(false);
    this.infoBanner.set(`Se importaron ${importedRows.length} fila(s) en la tabla. Revisa las celdas marcadas en rojo antes de guardar.`);
    this.errorBanner.set(null);
  }

  protected handleTablePaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (!text.includes('\t') && !text.includes('\n')) {
      return;
    }
    event.preventDefault();
    this.pasteText.set(text);
    this.applyPasteText();
  }

  protected openOptionsEditor(row: BulkTaskGridRow): void {
    const parsed = parseOptionsText(row.optionsText);
    this.optionsEditorItems.set(parsed.length >= 2 ? parsed : ['Opción 1', 'Opción 2']);
    this.optionsEditorRowKey.set(row.rowKey);
  }

  protected closeOptionsEditor(): void {
    this.optionsEditorRowKey.set(null);
  }

  protected addEditorOption(): void {
    this.optionsEditorItems.update((list) => [...list, `Opción ${list.length + 1}`]);
  }

  protected updateEditorOption(idx: number, value: string): void {
    this.optionsEditorItems.update((list) =>
      list.map((opt, i) => (i === idx ? value : opt)),
    );
  }

  protected removeEditorOption(idx: number): void {
    this.optionsEditorItems.update((list) => list.filter((_, i) => i !== idx));
  }

  protected applyOptionsEditor(): void {
    const key = this.optionsEditorRowKey();
    if (!key) {
      return;
    }
    const cleaned = parseOptionsText(this.optionsEditorItems().join(', '));
    this.rows.update((list) =>
      list.map((row) =>
        row.rowKey === key
          ? { ...row, optionsText: cleaned.join(', '), serverError: null }
          : row,
      ),
    );
    this.closeOptionsEditor();
  }

  protected saveBulk(): void {
    if (!this.canSubmit()) {
      return;
    }

    this.clearBanners();
    const allRows = this.rows();
    const allValidations = this.validations();
    const includeRows = this.skipInvalidConfirmed()
      ? allRows.filter((_, i) => allValidations[i].isValid)
      : allRows;

    const payloads: CreateProjectTaskPayload[] = includeRows.map((row) => {
      const type = row.questionType as TaskFormFieldType;
      const field: TaskFormFieldPayload = {
        id: generateUuid(),
        label: row.questionLabel.trim(),
        description: '',
        required: row.required,
        order: 0,
        type,
        config: this.buildFieldConfig(row, type),
      };

      return {
        title: row.title.trim(),
        description: '',
        status: 'PENDING',
        priority: row.priority,
        dueDate: row.dueDate.trim() || null,
        assignedToUserId: row.assignedToUserId.trim() || null,
        clientGeneratedId: row.clientGeneratedId,
        fields: [field],
      };
    });

    this.saving.set(true);
    this.projectsService
      .createTasksBulk(this.projectId(), {
        tasks: payloads,
        skipInvalidRows: this.skipInvalidConfirmed(),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (response) => {
          this.saved.emit(response);
        },
        error: (error: unknown) => {
          if (error instanceof ApiRequestError) {
            this.errorBanner.set(error.message);
          } else {
            this.errorBanner.set('No fue posible guardar el lote de tareas.');
          }
        },
      });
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

  protected countOptions(optionsText: string): number {
    return parseOptionsText(optionsText).length;
  }

  private buildFieldConfig(
    row: BulkTaskGridRow,
    type: TaskFormFieldType,
  ): Record<string, unknown> {
    if (type === 'DATE') {
      return { dateMode: row.dateMode };
    }
    if (type === 'TEXT') {
      return { multiline: row.multiline };
    }
    if (type === 'SINGLE_SELECT' || type === 'MULTI_SELECT') {
      return { options: parseOptionsText(row.optionsText) };
    }
    if (type === 'PHOTO' || type === 'FILE') {
      return { multiple: false, maxFiles: 1 };
    }
    return {};
  }

  private validateRow(row: BulkTaskGridRow): BulkRowValidation {
    const errors: string[] = [];
    const titleInvalid = row.title.trim().length === 0;
    if (titleInvalid) {
      errors.push('Título obligatorio');
    }

    const assigneeInvalid = row.assignedToUserId.trim().length === 0;
    if (assigneeInvalid) {
      errors.push('Selecciona un usuario');
    }

    const trimmedDate = row.dueDate.trim();
    const dueDateInvalid = trimmedDate.length > 0 && !isValidIsoDateOnly(trimmedDate);
    if (dueDateInvalid) {
      errors.push('Fecha inválida (YYYY-MM-DD)');
    }

    const questionLabelInvalid = row.questionLabel.trim().length === 0;
    if (questionLabelInvalid) {
      errors.push('Pregunta / evidencia obligatoria');
    }

    const questionTypeInvalid = !row.questionType;
    if (questionTypeInvalid) {
      errors.push('Selecciona un tipo de pregunta válido');
    }

    let optionsInvalid = false;
    if (
      row.questionType === 'SINGLE_SELECT' ||
      row.questionType === 'MULTI_SELECT'
    ) {
      const opts = parseOptionsText(row.optionsText);
      if (opts.length < 2) {
        optionsInvalid = true;
        errors.push('Mínimo 2 opciones distintas');
      }
    }

    if (row.serverError) {
      errors.push(row.serverError);
    }

    return {
      titleInvalid,
      assigneeInvalid,
      dueDateInvalid,
      questionLabelInvalid,
      questionTypeInvalid,
      optionsInvalid,
      errors,
      isValid:
        !titleInvalid &&
        !assigneeInvalid &&
        !dueDateInvalid &&
        !questionLabelInvalid &&
        !questionTypeInvalid &&
        !optionsInvalid,
    };
  }

  private clearBanners(): void {
    this.errorBanner.set(null);
    this.infoBanner.set(null);
  }
}
