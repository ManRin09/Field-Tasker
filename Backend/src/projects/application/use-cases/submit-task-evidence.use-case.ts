import type { LocalFileStorageService } from '../../../actas-documents/infrastructure/storage/local-file-storage.service.js';
import type { FileCompressionService } from '../../../storage/application/services/file-compression.service.js';
import type { StorageSettingsService } from '../../../storage/application/services/storage-settings.service.js';
import {
  DEFAULT_STORAGE_SETTINGS,
  getUploadSafetyMaxBytes,
} from '../../../storage/domain/constants/storage-policy.constants.js';
import type { ObjectStoragePort } from '../../../storage/domain/ports/object-storage.port.js';
import { cleanupTempFilePaths } from '../../../storage/infrastructure/storage/multer-temp-disk.config.js';
import {
  canTechRespondToTask,
  isUserApprovedProjectMember,
  type ProjectActor,
  type ProjectRecord,
  type ProjectTaskItem,
  type TaskSubmissionRecord,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
  TaskStorageQuotaExceededError,
} from '../../domain/errors/project-domain.errors.js';
import type {
  CreateTaskSubmissionFileInput,
  ProjectsRepositoryPort,
} from '../../domain/ports/projects.repository.port.js';
import { validateTaskSubmission } from '../../domain/validators/task-form.validator.js';
import type { SubmitTaskEvidenceInputDto } from '../dto/project.dto.js';

export class SubmitTaskEvidenceUseCase {
  constructor(
    private readonly projectsRepository: ProjectsRepositoryPort,
    private readonly localStorage?: LocalFileStorageService,
    private readonly storageSettingsService?: StorageSettingsService,
    private readonly fileCompressionService?: FileCompressionService,
    private readonly objectStorage?: ObjectStoragePort,
  ) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    taskId: string,
    input: SubmitTaskEvidenceInputDto,
  ): Promise<TaskSubmissionRecord> {
    const normalizedProjectId = projectId.trim();
    const normalizedTaskId = taskId.trim();

    const project = await this.projectsRepository.findByIdInTenant(
      normalizedProjectId,
      actor.tenantId,
    );
    if (!project) {
      const existsOutside = await this.projectsRepository.existsOutsideTenant(
        normalizedProjectId,
        actor.tenantId,
      );
      if (existsOutside) {
        await cleanupTempFilePaths(input.files.map((f) => f.tempFilePath));
        throw new ProjectForbiddenError(
          'No tienes permisos para enviar evidencias en otra empresa.',
        );
      }
      await cleanupTempFilePaths(input.files.map((f) => f.tempFilePath));
      throw new ProjectNotFoundError(normalizedProjectId);
    }

    const task = project.tasks.find((item) => item.id === normalizedTaskId);
    if (!task) {
      await cleanupTempFilePaths(input.files.map((f) => f.tempFilePath));
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.persistSubmission(actor, project, task, input);
  }

  async executeByTaskId(
    actor: ProjectActor,
    taskId: string,
    input: SubmitTaskEvidenceInputDto,
  ): Promise<TaskSubmissionRecord> {
    const normalizedTaskId = taskId.trim();
    const found = await this.projectsRepository.findTaskByIdInTenant?.(
      normalizedTaskId,
      actor.tenantId,
    );

    if (!found) {
      const existsOutside =
        await this.projectsRepository.existsTaskOutsideTenant?.(
          normalizedTaskId,
          actor.tenantId,
        );
      await cleanupTempFilePaths(input.files.map((f) => f.tempFilePath));
      if (existsOutside) {
        throw new ProjectForbiddenError(
          'No tienes permisos para enviar evidencias en otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.persistSubmission(actor, found.project, found.task, input);
  }

  private async persistSubmission(
    actor: ProjectActor,
    project: ProjectRecord,
    task: ProjectTaskItem,
    input: SubmitTaskEvidenceInputDto,
  ): Promise<TaskSubmissionRecord> {
    const tempPathsToClean: (string | undefined)[] = input.files.map(
      (f) => f.tempFilePath,
    );

    const savedObjects: Array<{
      readonly storagePath: string;
      readonly disk: string;
    }> = [];

    try {
      if (
        actor.role === 'SUPERVISOR' &&
        !isUserApprovedProjectMember(project, actor.userId)
      ) {
        throw new ProjectForbiddenError(
          'No cuentas con membresía aprobada para enviar evidencias en este proyecto.',
        );
      }

      if (
        actor.role === 'TECH' &&
        !canTechRespondToTask(project, task, actor.userId)
      ) {
        throw new ProjectForbiddenError(
          'Un técnico solo puede responder el formulario de sus tareas asignadas o disponibles.',
        );
      }

      const settings = this.storageSettingsService
        ? await this.storageSettingsService.getSettings(actor.tenantId)
        : { ...DEFAULT_STORAGE_SETTINGS };

      const tenantPerFileMaxBytes =
        settings.perFileLimitEnabled &&
        settings.perFileMaxSizeMb !== null &&
        settings.perFileMaxSizeMb > 0
          ? settings.perFileMaxSizeMb * 1024 * 1024
          : null;

      const projectFileMaxBytes =
        project.settings?.fileLimitEnabled &&
        project.settings.fileMaxSizeMb !== null &&
        project.settings.fileMaxSizeMb > 0
          ? project.settings.fileMaxSizeMb * 1024 * 1024
          : null;

      const projectPhotoMaxBytes =
        project.settings?.photoLimitEnabled &&
        project.settings.photoMaxSizeMb !== null &&
        project.settings.photoMaxSizeMb > 0
          ? project.settings.photoMaxSizeMb * 1024 * 1024
          : null;

      const minLimit = (a: number | null, b: number | null): number | null => {
        if (a !== null && b !== null) return Math.min(a, b);
        return a ?? b;
      };

      const fileMaxBytes = minLimit(tenantPerFileMaxBytes, projectFileMaxBytes);
      const photoMaxBytes = minLimit(
        tenantPerFileMaxBytes,
        projectPhotoMaxBytes,
      );

      const validation = validateTaskSubmission(
        task.fields ?? [],
        input.answers,
        input.files,
        {
          safetyMaxBytes: getUploadSafetyMaxBytes(),
          fileMaxBytes,
          photoMaxBytes,
        },
      );

      // Process compression before checking final stored quota
      const processedEntries: Array<{
        readonly fieldId: string;
        readonly fieldType: 'PHOTO' | 'FILE';
        readonly originalName: string;
        readonly mimeType: string;
        readonly originalSizeBytes: number;
        readonly storedSizeBytes: number;
        readonly savedBytes: number;
        readonly isCompressed: boolean;
        readonly compressionEncoding: 'webp' | null;
        readonly tempFilePath?: string;
        readonly buffer?: Buffer;
      }> = [];

      let totalStoredBytes = 0;

      for (const file of validation.validatedFiles) {
        if (this.fileCompressionService) {
          const processed = await this.fileCompressionService.processFile(
            file,
            file.fieldType,
          );
          tempPathsToClean.push(...processed.cleanupPaths);
          totalStoredBytes += processed.storedSizeBytes;
          processedEntries.push({
            fieldId: file.fieldId,
            fieldType: file.fieldType,
            originalName: processed.originalName,
            mimeType: processed.mimeType,
            originalSizeBytes: processed.originalSizeBytes,
            storedSizeBytes: processed.storedSizeBytes,
            savedBytes: processed.savedBytes,
            isCompressed: processed.isCompressed,
            compressionEncoding: processed.compressionEncoding,
            tempFilePath: processed.tempFilePath,
            buffer: processed.buffer,
          });
        } else {
          totalStoredBytes += file.sizeBytes;
          processedEntries.push({
            fieldId: file.fieldId,
            fieldType: file.fieldType,
            originalName: file.originalName,
            mimeType: file.mimeType || 'application/octet-stream',
            originalSizeBytes: file.sizeBytes,
            storedSizeBytes: file.sizeBytes,
            savedBytes: 0,
            isCompressed: false,
            compressionEncoding: null,
            tempFilePath: file.tempFilePath,
            buffer: file.buffer,
          });
        }
      }

      if (
        totalStoredBytes > 0 &&
        this.projectsRepository.checkTenantStorageQuota
      ) {
        const hasQuota = await this.projectsRepository.checkTenantStorageQuota(
          actor.tenantId,
          totalStoredBytes,
        );
        if (!hasQuota) {
          throw new TaskStorageQuotaExceededError();
        }
      }

      const savedFiles: CreateTaskSubmissionFileInput[] = [];

      for (const entry of processedEntries) {
        let storagePath: string;
        let disk: string;

        if (this.objectStorage) {
          const stored = await this.objectStorage.saveFromFileOrBuffer({
            tenantId: actor.tenantId,
            projectId: project.id,
            originalName: entry.originalName,
            mimeType: entry.mimeType,
            tempFilePath: entry.tempFilePath,
            buffer: entry.buffer,
          });
          storagePath = stored.storagePath;
          disk = stored.disk;
        } else if (this.localStorage && entry.buffer) {
          const stored = await this.localStorage.saveFile({
            tenantId: actor.tenantId,
            projectId: project.id,
            originalName: entry.originalName,
            buffer: entry.buffer,
          });
          storagePath = stored.storagePath;
          disk = stored.disk;
        } else {
          throw new Error(
            'No hay adaptador de almacenamiento disponible para guardar el archivo.',
          );
        }

        savedObjects.push({ storagePath, disk });
        savedFiles.push({
          fieldId: entry.fieldId,
          fieldType: entry.fieldType,
          originalName: entry.originalName,
          storagePath,
          disk,
          mimeType: entry.mimeType,
          sizeBytes: entry.storedSizeBytes,
          originalSizeBytes: entry.originalSizeBytes,
          savedBytes: entry.savedBytes,
          isCompressed: entry.isCompressed,
          compressionEncoding: entry.compressionEncoding,
          uploadedById: actor.userId,
        });
      }

      const submission =
        await this.projectsRepository.createTaskSubmissionInTenant?.(
          project.id,
          actor.tenantId,
          task.id,
          {
            clientGeneratedId: input.clientGeneratedId?.trim() || null,
            answers: validation.normalizedAnswers,
            notes: input.notes?.trim() ?? '',
            submittedByUserId: actor.userId,
            submittedByName: actor.email,
            files: savedFiles,
          },
        );

      if (!submission) {
        throw new ProjectTaskNotFoundError(task.id);
      }

      return submission;
    } catch (error) {
      await Promise.allSettled(
        savedObjects.map((obj) =>
          this.objectStorage
            ? this.objectStorage.deleteObject(obj.storagePath, obj.disk)
            : this.localStorage?.deleteFile(obj.storagePath),
        ),
      );
      throw error;
    } finally {
      await cleanupTempFilePaths(tempPathsToClean);
    }
  }
}
