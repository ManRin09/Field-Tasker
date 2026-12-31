import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, type Observable } from 'rxjs';
import { ApiRequestError } from '../../../core/models/auth.model';
import {
  ActasDocumentFile,
  ActasFolderItem,
  ActasFolderTreeOption,
  BreadcrumbItem,
  collectDescendantFolderIds,
  formatFileSize,
  resolveFileIcon,
  resolveFileTypeLabel,
} from '../../../models/actas-documents.model';
import { ActasDocumentsService } from '../../../services/actas-documents.service';

type ExplorerActionTarget =
  | { readonly kind: 'folder'; readonly item: ActasFolderItem }
  | { readonly kind: 'file'; readonly item: ActasDocumentFile };

@Component({
  selector: 'app-actas-file-explorer',
  imports: [ReactiveFormsModule],
  templateUrl: './actas-file-explorer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ActasFileExplorerComponent {
  private readonly actasService = inject(ActasDocumentsService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly projectId = input<string | null>(null);
  readonly canManage = input<boolean>(false);
  readonly canDeleteRecursive = input<boolean>(false);
  readonly canUpload = input<boolean>(true);

  protected readonly loading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly feedbackMessage = signal<string | null>(null);
  protected readonly currentParentId = signal<string | null>(null);

  protected readonly breadcrumbs = signal<readonly BreadcrumbItem[]>([
    { id: null, name: 'Actas y Firmas' },
  ]);
  protected readonly folders = signal<readonly ActasFolderItem[]>([]);
  protected readonly files = signal<readonly ActasDocumentFile[]>([]);
  protected readonly allFolders = signal<readonly ActasFolderTreeOption[]>([]);

  protected readonly openMenuKey = signal<string | null>(null);

  // Modals
  protected readonly createFolderOpen = signal(false);
  protected readonly savingFolder = signal(false);
  protected readonly folderFormError = signal<string | null>(null);

  protected readonly uploadModalOpen = signal(false);
  protected readonly selectedFiles = signal<readonly File[]>([]);
  protected readonly uploadingFiles = signal(false);
  protected readonly uploadError = signal<string | null>(null);

  protected readonly renameTarget = signal<ExplorerActionTarget | null>(null);
  protected readonly renaming = signal(false);
  protected readonly renameError = signal<string | null>(null);

  protected readonly moveTarget = signal<ExplorerActionTarget | null>(null);
  protected readonly selectedDestinationId = signal<string | null>(null);
  protected readonly moving = signal(false);
  protected readonly moveError = signal<string | null>(null);

  protected readonly deleteTarget = signal<ExplorerActionTarget | null>(null);
  protected readonly deleteRequiresRecursive = signal(false);
  protected readonly deleting = signal(false);
  protected readonly deleteError = signal<string | null>(null);

  protected readonly createFolderForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(120)]],
  });

  protected readonly renameForm = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(200)]],
  });

  protected readonly uploadForm = this.fb.group({
    title: ['', [Validators.maxLength(200)]],
  });

  protected readonly canGoUp = computed(() => this.breadcrumbs().length > 1);

  protected readonly moveOptions = computed(() => {
    const target = this.moveTarget();
    const tree = this.allFolders();
    if (!target) {
      return [];
    }
    const blocked =
      target.kind === 'folder' ? collectDescendantFolderIds(target.item.id, tree) : new Set<string>();

    return tree.map((option) => ({
      ...option,
      disabled: blocked.has(option.id),
      isCurrentLocation:
        target.kind === 'folder'
          ? target.item.parentId === option.id
          : target.item.folderId === option.id,
    }));
  });

  protected readonly isRootCurrentForMove = computed(() => {
    const target = this.moveTarget();
    if (!target) {
      return false;
    }
    return target.kind === 'folder' ? target.item.parentId === null : target.item.folderId === null;
  });

  protected readonly formatFileSize = formatFileSize;
  protected readonly resolveFileIcon = resolveFileIcon;
  protected readonly resolveFileTypeLabel = resolveFileTypeLabel;

  constructor() {
    effect(() => {
      const nextProjectId = this.projectId();
      untracked(() => {
        this.currentParentId.set(null);
        this.openMenuKey.set(null);
        this.loadContents(null, nextProjectId);
      });
    });
  }

  protected loadContents(
    parentId: string | null = this.currentParentId(),
    projectId: string | null = this.projectId(),
  ): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.openMenuKey.set(null);

    this.actasService
      .listContents({ projectId, parentId })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (data) => {
          this.currentParentId.set(parentId);
          this.breadcrumbs.set(data.breadcrumbs);
          this.folders.set(data.folders);
          this.files.set(data.files);
          this.allFolders.set(data.allFolders);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudo cargar el contenido de Actas y Firmas.',
          );
        },
      });
  }

  protected openFolder(folderId: string | null): void {
    if (folderId === this.currentParentId() && !this.errorMessage()) {
      return;
    }
    this.clearFeedback();
    this.loadContents(folderId, this.projectId());
  }

  protected goUpOneLevel(): void {
    const trail = this.breadcrumbs();
    if (trail.length < 2) {
      return;
    }
    const parent = trail[trail.length - 2];
    this.openFolder(parent.id);
  }

  protected toggleItemMenu(key: string): void {
    this.openMenuKey.update((current) => (current === key ? null : key));
  }

  protected closeMenu(): void {
    this.openMenuKey.set(null);
  }

  // Create Folder
  protected openCreateFolderModal(): void {
    this.clearFeedback();
    this.folderFormError.set(null);
    this.createFolderForm.reset({ name: '' });
    this.createFolderOpen.set(true);
  }

  protected closeCreateFolderModal(): void {
    this.createFolderOpen.set(false);
    this.folderFormError.set(null);
  }

  protected submitCreateFolder(): void {
    if (this.savingFolder()) {
      return;
    }
    this.createFolderForm.markAllAsTouched();
    if (this.createFolderForm.invalid) {
      this.folderFormError.set('Ingresa un nombre válido para la carpeta.');
      return;
    }

    const name = this.createFolderForm.controls.name.value.trim();
    this.savingFolder.set(true);
    this.folderFormError.set(null);

    this.actasService
      .createFolder({
        name,
        parentId: this.currentParentId(),
        projectId: this.projectId(),
      })
      .pipe(finalize(() => this.savingFolder.set(false)))
      .subscribe({
        next: (created) => {
          this.closeCreateFolderModal();
          this.feedbackMessage.set(`Carpeta "${created.name}" creada correctamente.`);
          this.loadContents(this.currentParentId(), this.projectId());
        },
        error: (error: unknown) => {
          this.folderFormError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible crear la carpeta.',
          );
        },
      });
  }

  // Upload Files
  protected openUploadModal(): void {
    this.clearFeedback();
    this.uploadError.set(null);
    this.selectedFiles.set([]);
    this.uploadForm.reset({ title: '' });
    this.uploadModalOpen.set(true);
  }

  protected closeUploadModal(): void {
    this.uploadModalOpen.set(false);
    this.selectedFiles.set([]);
    this.uploadError.set(null);
  }

  protected onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    this.selectedFiles.set(files);
    this.uploadError.set(null);
  }

  protected submitUploadFiles(): void {
    const files = this.selectedFiles();
    if (this.uploadingFiles()) {
      return;
    }
    if (files.length === 0) {
      this.uploadError.set('Selecciona al menos un archivo para subir.');
      return;
    }

    this.uploadingFiles.set(true);
    this.uploadError.set(null);

    this.actasService
      .uploadFiles({
        files,
        projectId: this.projectId(),
        folderId: this.currentParentId(),
        title: this.uploadForm.controls.title.value.trim() || undefined,
      })
      .pipe(finalize(() => this.uploadingFiles.set(false)))
      .subscribe({
        next: (uploaded) => {
          this.closeUploadModal();
          this.feedbackMessage.set(
            uploaded.length === 1
              ? `Archivo "${uploaded[0].title}" subido correctamente.`
              : `${uploaded.length} archivos subidos correctamente.`,
          );
          this.loadContents(this.currentParentId(), this.projectId());
        },
        error: (error: unknown) => {
          this.uploadError.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No fue posible subir los archivos seleccionados.',
          );
        },
      });
  }

  // Rename
  protected openRenameFolder(folder: ActasFolderItem): void {
    this.closeMenu();
    this.clearFeedback();
    this.renameError.set(null);
    this.renameForm.reset({ name: folder.name });
    this.renameTarget.set({ kind: 'folder', item: folder });
  }

  protected openRenameFile(file: ActasDocumentFile): void {
    this.closeMenu();
    this.clearFeedback();
    this.renameError.set(null);
    this.renameForm.reset({ name: file.title });
    this.renameTarget.set({ kind: 'file', item: file });
  }

  protected closeRenameModal(): void {
    this.renameTarget.set(null);
    this.renameError.set(null);
  }

  protected submitRename(): void {
    const target = this.renameTarget();
    if (!target || this.renaming()) {
      return;
    }
    this.renameForm.markAllAsTouched();
    const nextName = this.renameForm.controls.name.value.trim();
    if (!nextName) {
      this.renameError.set('El nuevo nombre no puede estar vacío.');
      return;
    }

    this.renaming.set(true);
    this.renameError.set(null);

    const request$: Observable<unknown> =
      target.kind === 'folder'
        ? this.actasService.updateFolder(target.item.id, { name: nextName })
        : this.actasService.renameFile(target.item.id, { title: nextName });

    request$.pipe(finalize(() => this.renaming.set(false))).subscribe({
      next: () => {
        this.closeRenameModal();
        this.feedbackMessage.set(
          target.kind === 'folder'
            ? `Carpeta renombrada a "${nextName}".`
            : `Archivo renombrado a "${nextName}".`,
        );
        this.loadContents(this.currentParentId(), this.projectId());
      },
      error: (error: unknown) => {
        this.renameError.set(
          error instanceof ApiRequestError
            ? error.message
            : 'No fue posible renombrar el elemento.',
        );
      },
    });
  }

  // Move
  protected openMoveFolder(folder: ActasFolderItem): void {
    this.closeMenu();
    this.clearFeedback();
    this.moveError.set(null);
    this.selectedDestinationId.set(folder.parentId);
    this.moveTarget.set({ kind: 'folder', item: folder });
  }

  protected openMoveFile(file: ActasDocumentFile): void {
    this.closeMenu();
    this.clearFeedback();
    this.moveError.set(null);
    this.selectedDestinationId.set(file.folderId);
    this.moveTarget.set({ kind: 'file', item: file });
  }

  protected closeMoveModal(): void {
    this.moveTarget.set(null);
    this.moveError.set(null);
  }

  protected selectMoveDestination(folderId: string | null): void {
    this.selectedDestinationId.set(folderId);
  }

  protected submitMove(): void {
    const target = this.moveTarget();
    if (!target || this.moving()) {
      return;
    }

    const destinationId = this.selectedDestinationId();
    this.moving.set(true);
    this.moveError.set(null);

    const request$: Observable<unknown> =
      target.kind === 'folder'
        ? this.actasService.updateFolder(target.item.id, { parentId: destinationId })
        : this.actasService.moveFile(target.item.id, destinationId);

    request$.pipe(finalize(() => this.moving.set(false))).subscribe({
      next: () => {
        this.closeMoveModal();
        this.feedbackMessage.set(
          target.kind === 'folder'
            ? 'Carpeta movida correctamente.'
            : 'Archivo movido correctamente.',
        );
        this.loadContents(this.currentParentId(), this.projectId());
      },
      error: (error: unknown) => {
        this.moveError.set(
          error instanceof ApiRequestError
            ? error.message
            : 'No fue posible mover el elemento.',
        );
      },
    });
  }

  // Delete
  protected openDeleteFolder(folder: ActasFolderItem): void {
    this.closeMenu();
    this.clearFeedback();
    this.deleteError.set(null);
    this.deleteRequiresRecursive.set(false);
    this.deleteTarget.set({ kind: 'folder', item: folder });
  }

  protected openDeleteFile(file: ActasDocumentFile): void {
    this.closeMenu();
    this.clearFeedback();
    this.deleteError.set(null);
    this.deleteRequiresRecursive.set(false);
    this.deleteTarget.set({ kind: 'file', item: file });
  }

  protected closeDeleteModal(): void {
    this.deleteTarget.set(null);
    this.deleteRequiresRecursive.set(false);
    this.deleteError.set(null);
  }

  protected confirmDelete(recursive = false): void {
    const target = this.deleteTarget();
    if (!target || this.deleting()) {
      return;
    }

    this.deleting.set(true);
    this.deleteError.set(null);

    const request$: Observable<unknown> =
      target.kind === 'folder'
        ? this.actasService.deleteFolder(target.item.id, recursive)
        : this.actasService.deleteFile(target.item.id);

    request$.pipe(finalize(() => this.deleting.set(false))).subscribe({
      next: () => {
        this.closeDeleteModal();
        this.feedbackMessage.set(
          target.kind === 'folder'
            ? 'Carpeta eliminada correctamente.'
            : 'Archivo eliminado correctamente.',
        );
        this.loadContents(this.currentParentId(), this.projectId());
      },
      error: (error: unknown) => {
        if (
          target.kind === 'folder' &&
          error instanceof ApiRequestError &&
          error.code === 'FOLDER_NOT_EMPTY'
        ) {
          this.deleteRequiresRecursive.set(true);
          this.deleteError.set(error.message);
          return;
        }
        this.deleteError.set(
          error instanceof ApiRequestError
            ? error.message
            : 'No fue posible eliminar el elemento.',
        );
      },
    });
  }

  // Download / View
  protected downloadFile(file: ActasDocumentFile, asAttachment = true): void {
    this.closeMenu();
    if (!file.hasBinaryContent) {
      this.errorMessage.set(
        `El archivo "${file.originalName}" es un registro de evidencia sin binario local descargable.`,
      );
      return;
    }

    this.actasService.downloadFileBlob(file.id, asAttachment).subscribe({
      next: (blob) => {
        if (typeof window === 'undefined' || typeof URL.createObjectURL !== 'function') {
          return;
        }
        const objectUrl = URL.createObjectURL(blob);
        if (asAttachment) {
          const anchor = document.createElement('a');
          anchor.href = objectUrl;
          anchor.download = file.originalName;
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        } else {
          window.open(objectUrl, '_blank', 'noopener,noreferrer');
          setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
        }
      },
      error: (error: unknown) => {
        this.errorMessage.set(
          error instanceof ApiRequestError
            ? error.message
            : 'No se pudo descargar el archivo.',
        );
      },
    });
  }

  protected dismissFeedback(): void {
    this.feedbackMessage.set(null);
  }

  protected dismissError(): void {
    this.errorMessage.set(null);
  }

  protected formatDate(isoDate: string): string {
    const parsed = new Date(isoDate);
    if (Number.isNaN(parsed.getTime())) {
      return '';
    }
    return new Intl.DateTimeFormat('es-CO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(parsed);
  }

  private clearFeedback(): void {
    this.feedbackMessage.set(null);
    this.errorMessage.set(null);
  }
}
