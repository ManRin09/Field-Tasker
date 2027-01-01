import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, finalize, forkJoin, of } from 'rxjs';
import { ApiRequestError } from '../../../core/models/auth.model';
import {
  ProjectSettingsConfig,
  ProjectTaskItem,
  TaskDetail,
  TaskFormField,
  TaskSubmission,
  TaskSubmissionFile,
} from '../../../models/project-detail.model';
import type { StoragePolicySettings } from '../../../models/storage-settings.model';
import { ProjectsService } from '../../../services/projects.service';

interface SelectedFileEntry {
  readonly file: File;
  readonly previewUrl: string | null;
}

const ALLOWED_PHOTO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_PHOTO_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const INTEGER_REGEX = /^-?\d+$/;
const DECIMAL_REGEX = /^-?\d+(\.\d+)?$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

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

function extractExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

@Component({
  selector: 'app-task-evidence-submission-modal',
  imports: [FormsModule],
  templateUrl: './task-evidence-submission-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
})
export class TaskEvidenceSubmissionModalComponent {
  private readonly projectsService = inject(ProjectsService);
  private readonly destroyRef = inject(DestroyRef);

  readonly task = input.required<ProjectTaskItem>();
  readonly canSubmit = input<boolean>(true);
  readonly storagePolicy = input<StoragePolicySettings | undefined>(undefined);
  readonly projectSettings = input<ProjectSettingsConfig | undefined>(undefined);

  readonly closed = output<void>();
  readonly submitted = output<TaskSubmission>();

  protected readonly activeTab = signal<'fill' | 'history'>('fill');
  protected readonly loading = signal(true);
  protected readonly submitting = signal(false);
  protected readonly errorBanner = signal<string | null>(null);
  protected readonly successBanner = signal<string | null>(null);

  protected readonly taskDetail = signal<TaskDetail | null>(null);
  protected readonly submissions = signal<readonly TaskSubmission[]>([]);

  protected readonly answers = signal<Record<string, unknown>>({});
  protected readonly selectedFiles = signal<Record<string, SelectedFileEntry[]>>({});
  protected readonly fieldErrors = signal<Record<string, string>>({});
  protected readonly notes = signal('');

  protected readonly previewUrlsByFileId = signal<Record<string, string>>({});
  private readonly createdObjectUrls: string[] = [];

  protected readonly effectivePolicy = computed<StoragePolicySettings | undefined>(
    () => this.taskDetail()?.storagePolicy ?? this.storagePolicy(),
  );

  protected readonly effectiveProjectSettings = computed<ProjectSettingsConfig | undefined>(
    () => this.taskDetail()?.projectSettings ?? this.projectSettings(),
  );

  protected readonly activePerFileLimitMb = computed<number | null>(() => {
    const policy = this.effectivePolicy();
    if (policy?.perFileLimitEnabled && policy.perFileMaxSizeMb && policy.perFileMaxSizeMb > 0) {
      return policy.perFileMaxSizeMb;
    }
    return null;
  });

  protected readonly activePhotoLimitMb = computed<number | null>(() => {
    const tenantLimit = this.activePerFileLimitMb();
    const ps = this.effectiveProjectSettings();
    const projectLimit =
      ps?.photoLimitEnabled && ps.photoMaxSizeMb && ps.photoMaxSizeMb > 0
        ? ps.photoMaxSizeMb
        : null;
    if (tenantLimit !== null && projectLimit !== null) {
      return Math.min(tenantLimit, projectLimit);
    }
    return tenantLimit ?? projectLimit;
  });

  protected readonly activeFileLimitMb = computed<number | null>(() => {
    const tenantLimit = this.activePerFileLimitMb();
    const ps = this.effectiveProjectSettings();
    const projectLimit =
      ps?.fileLimitEnabled && ps.fileMaxSizeMb && ps.fileMaxSizeMb > 0
        ? ps.fileMaxSizeMb
        : null;
    if (tenantLimit !== null && projectLimit !== null) {
      return Math.min(tenantLimit, projectLimit);
    }
    return tenantLimit ?? projectLimit;
  });

  protected readonly fields = computed<readonly TaskFormField[]>(() => {
    const detail = this.taskDetail();
    const source = detail ? detail.fields : (this.task().fields ?? []);
    return [...source].sort((a, b) => a.order - b.order);
  });

  protected readonly activeTaskTitle = computed(
    () => this.taskDetail()?.title ?? this.task().title,
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      for (const url of this.createdObjectUrls) {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(url);
        }
      }
      this.createdObjectUrls.length = 0;
    });

    effect(() => {
      const currentTask = this.task();
      const allowSubmit = this.canSubmit();
      untracked(() => {
        this.activeTab.set(allowSubmit ? 'fill' : 'history');
        this.errorBanner.set(null);
        this.successBanner.set(null);
        this.loadTaskAndSubmissions(currentTask.id);
      });
    });
  }

  private loadTaskAndSubmissions(taskId: string): void {
    this.loading.set(true);
    this.clearAllSelectedFiles();
    this.fieldErrors.set({});
    this.notes.set('');

    forkJoin({
      detail: this.projectsService
        .getTaskDetail(taskId)
        .pipe(catchError(() => of(null))),
      submissions: this.projectsService
        .listTaskSubmissions(taskId)
        .pipe(catchError(() => of([] as readonly TaskSubmission[]))),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: ({ detail, submissions }) => {
          this.taskDetail.set(detail);
          this.submissions.set(submissions);
          this.initializeAnswers(detail?.fields ?? this.task().fields ?? []);
        },
      });
  }

  private initializeAnswers(fields: readonly TaskFormField[]): void {
    const initial: Record<string, unknown> = {};
    const today = todayIsoDate();
    for (const field of fields) {
      if (field.type === 'DATE' && field.config?.dateMode === 'auto') {
        initial[field.id] = today;
      } else if (field.type === 'MULTI_SELECT') {
        initial[field.id] = [];
      } else {
        initial[field.id] = '';
      }
    }
    this.answers.set(initial);
  }

  protected getTextAnswer(fieldId: string): string {
    const val = this.answers()[fieldId];
    return typeof val === 'string' ? val : val !== undefined && val !== null ? String(val) : '';
  }

  protected setAnswer(fieldId: string, value: unknown): void {
    this.answers.update((prev) => ({ ...prev, [fieldId]: value }));
    this.clearFieldError(fieldId);
  }

  protected onIntegerInput(fieldId: string, raw: string): void {
    this.answers.update((prev) => ({ ...prev, [fieldId]: raw }));
    const trimmed = raw.trim();
    if (!trimmed) {
      this.clearFieldError(fieldId);
      return;
    }
    if (!INTEGER_REGEX.test(trimmed)) {
      this.setFieldError(
        fieldId,
        'Solo se permiten números enteros válidos (sin punto ni coma decimal).',
      );
    } else {
      this.clearFieldError(fieldId);
    }
  }

  protected onDecimalInput(fieldId: string, raw: string): void {
    this.answers.update((prev) => ({ ...prev, [fieldId]: raw }));
    const trimmed = raw.trim();
    if (!trimmed) {
      this.clearFieldError(fieldId);
      return;
    }
    if (!DECIMAL_REGEX.test(trimmed)) {
      this.setFieldError(
        fieldId,
        'Ingresa un número entero o decimal válido usando punto (ej. 12.5).',
      );
    } else {
      this.clearFieldError(fieldId);
    }
  }

  protected isMultiOptionChecked(fieldId: string, option: string): boolean {
    const current = this.answers()[fieldId];
    return Array.isArray(current) && current.includes(option);
  }

  protected toggleMultiOption(fieldId: string, option: string, checked: boolean): void {
    const current = this.answers()[fieldId];
    const list = Array.isArray(current) ? [...(current as string[])] : [];
    const next = checked
      ? list.includes(option)
        ? list
        : [...list, option]
      : list.filter((item) => item !== option);
    this.setAnswer(fieldId, next);
  }

  protected getFiles(fieldId: string): readonly SelectedFileEntry[] {
    return this.selectedFiles()[fieldId] ?? [];
  }

  protected onFileSelected(field: TaskFormField, event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    if (files.length === 0) {
      return;
    }

    const multiple = field.config?.multiple === true;
    const maxFiles = field.config?.maxFiles ?? (multiple ? 5 : 1);
    const currentEntries = multiple ? [...(this.selectedFiles()[field.id] ?? [])] : [];

    if (!multiple) {
      for (const old of this.selectedFiles()[field.id] ?? []) {
        this.revokeUrl(old.previewUrl);
      }
    }

    for (const file of files) {
      if (field.type === 'PHOTO') {
        const mime = file.type.trim().toLowerCase();
        const ext = extractExtension(file.name);
        if (!ALLOWED_PHOTO_MIMES.has(mime) || !ALLOWED_PHOTO_EXTS.has(ext)) {
          this.setFieldError(
            field.id,
            `Formato no permitido (${file.name}). Solo se aceptan imágenes .jpg, .jpeg, .png o .webp.`,
          );
          input.value = '';
          return;
        }
      }

      const activeLimitMb =
        field.type === 'PHOTO' ? this.activePhotoLimitMb() : this.activeFileLimitMb();
      if (activeLimitMb !== null && file.size > activeLimitMb * 1024 * 1024) {
        this.setFieldError(
          field.id,
          field.type === 'PHOTO'
            ? `La foto "${file.name}" supera el límite máximo configurado para fotos (${activeLimitMb} MB).`
            : `El archivo "${file.name}" supera el límite máximo configurado para archivos (${activeLimitMb} MB).`,
        );
        input.value = '';
        return;
      }

      if (currentEntries.length >= maxFiles) {
        this.setFieldError(field.id, `Máximo ${maxFiles} archivo(s) permitido(s) en este campo.`);
        break;
      }

      let previewUrl: string | null = null;
      if (
        field.type === 'PHOTO' &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      ) {
        previewUrl = URL.createObjectURL(file);
        this.createdObjectUrls.push(previewUrl);
      }
      currentEntries.push({ file, previewUrl });
    }

    this.selectedFiles.update((prev) => ({ ...prev, [field.id]: currentEntries }));
    if (currentEntries.length > 0 && !this.fieldErrors()[field.id]?.includes('Máximo')) {
      this.clearFieldError(field.id);
    }
    input.value = '';
  }

  protected removeSelectedFile(fieldId: string, index: number): void {
    const entries = [...(this.selectedFiles()[fieldId] ?? [])];
    const [removed] = entries.splice(index, 1);
    if (removed?.previewUrl) {
      this.revokeUrl(removed.previewUrl);
    }
    this.selectedFiles.update((prev) => ({ ...prev, [fieldId]: entries }));
    this.clearFieldError(fieldId);
  }

  protected submit(): void {
    if (!this.canSubmit() || this.submitting()) {
      return;
    }

    this.errorBanner.set(null);
    this.successBanner.set(null);

    const errors: Record<string, string> = {};
    const normalizedAnswers: Record<string, unknown> = {};
    const formFields = this.fields();

    for (const field of formFields) {
      if (field.type === 'PHOTO' || field.type === 'FILE') {
        const files = this.selectedFiles()[field.id] ?? [];
        if (field.required && files.length === 0) {
          errors[field.id] = 'Debes adjuntar al menos un archivo.';
        }
        continue;
      }

      const raw = this.answers()[field.id];

      if (field.type === 'MULTI_SELECT') {
        const selected = Array.isArray(raw) ? (raw as string[]) : [];
        if (field.required && selected.length === 0) {
          errors[field.id] = 'Selecciona al menos una opción.';
        } else if (selected.length > 0) {
          normalizedAnswers[field.id] = selected;
        }
        continue;
      }

      const textVal = typeof raw === 'string' ? raw.trim() : raw !== undefined && raw !== null ? String(raw).trim() : '';

      if (!textVal) {
        if (field.required) {
          errors[field.id] = 'Este campo es obligatorio.';
        }
        continue;
      }

      if (field.type === 'DATE') {
        if (!DATE_REGEX.test(textVal)) {
          errors[field.id] = 'Fecha inválida (formato esperado YYYY-MM-DD).';
          continue;
        }
        normalizedAnswers[field.id] = textVal;
      } else if (field.type === 'TIME') {
        if (!TIME_REGEX.test(textVal)) {
          errors[field.id] = 'Hora inválida (formato esperado HH:mm).';
          continue;
        }
        normalizedAnswers[field.id] = textVal;
      } else if (field.type === 'INTEGER') {
        if (!INTEGER_REGEX.test(textVal)) {
          errors[field.id] =
            'Solo se permiten números enteros válidos (sin punto ni coma decimal).';
          continue;
        }
        normalizedAnswers[field.id] = Number(textVal);
      } else if (field.type === 'DECIMAL') {
        if (!DECIMAL_REGEX.test(textVal)) {
          errors[field.id] = 'Ingresa un número decimal válido usando punto (ej. 12.5).';
          continue;
        }
        normalizedAnswers[field.id] = Number(textVal);
      } else {
        normalizedAnswers[field.id] = textVal;
      }
    }

    if (Object.keys(errors).length > 0) {
      this.fieldErrors.set(errors);
      this.errorBanner.set('Corrige los campos marcados antes de enviar la evidencia.');
      return;
    }

    const formData = new FormData();
    formData.append('answers', JSON.stringify(normalizedAnswers));
    formData.append('clientGeneratedId', generateUuid());
    if (this.notes().trim()) {
      formData.append('notes', this.notes().trim());
    }

    for (const field of formFields) {
      if (field.type === 'PHOTO' || field.type === 'FILE') {
        for (const entry of this.selectedFiles()[field.id] ?? []) {
          formData.append(`field_${field.id}`, entry.file, entry.file.name);
        }
      }
    }

    this.submitting.set(true);
    const taskId = this.task().id;

    this.projectsService
      .submitTaskEvidence(taskId, formData)
      .pipe(finalize(() => this.submitting.set(false)))
      .subscribe({
        next: (created) => {
          this.successBanner.set('Evidencia registrada correctamente.');
          this.submissions.update((prev) => [created, ...prev]);
          this.clearAllSelectedFiles();
          this.notes.set('');
          this.fieldErrors.set({});
          this.initializeAnswers(formFields);
          this.activeTab.set('history');
          this.submitted.emit(created);
        },
        error: (error: unknown) => {
          this.errorBanner.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible enviar la evidencia.',
          );
        },
      });
  }

  protected loadFilePreview(file: TaskSubmissionFile): void {
    if (this.previewUrlsByFileId()[file.id]) {
      return;
    }
    this.projectsService
      .downloadSubmissionFileBlob(this.task().id, file.submissionId, file.id, false)
      .subscribe({
        next: (blob) => {
          if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            const url = URL.createObjectURL(blob);
            this.createdObjectUrls.push(url);
            this.previewUrlsByFileId.update((prev) => ({ ...prev, [file.id]: url }));
          }
        },
      });
  }

  protected downloadFile(file: TaskSubmissionFile): void {
    this.projectsService
      .downloadSubmissionFileBlob(this.task().id, file.submissionId, file.id, true)
      .subscribe({
        next: (blob) => {
          if (
            typeof URL === 'undefined' ||
            typeof document === 'undefined' ||
            typeof URL.createObjectURL !== 'function'
          ) {
            return;
          }
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = file.originalName;
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
      });
  }

  protected formatAnswerValue(submission: TaskSubmission, field: TaskFormField): string {
    const val = submission.answers[field.id];
    if (val === undefined || val === null || val === '') {
      return '—';
    }
    if (Array.isArray(val)) {
      return val.join(', ');
    }
    return String(val);
  }

  protected filesForField(
    submission: TaskSubmission,
    fieldId: string,
  ): readonly TaskSubmissionFile[] {
    return submission.files.filter((f) => f.fieldId === fieldId);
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

  protected formatDateTime(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
      return iso;
    }
    return date.toLocaleString('es-CO', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  protected initials(name: string): string {
    const parts = name
      .trim()
      .split(/[\s@.]+/)
      .filter((s) => s.length > 0);
    if (parts.length === 0) {
      return 'FT';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }

  private setFieldError(fieldId: string, message: string): void {
    this.fieldErrors.update((prev) => ({ ...prev, [fieldId]: message }));
  }

  private clearFieldError(fieldId: string): void {
    this.fieldErrors.update((prev) => {
      if (!(fieldId in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  }

  private clearAllSelectedFiles(): void {
    for (const entries of Object.values(this.selectedFiles())) {
      for (const entry of entries) {
        this.revokeUrl(entry.previewUrl);
      }
    }
    this.selectedFiles.set({});
  }

  private revokeUrl(url: string | null): void {
    if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(url);
    }
  }
}
