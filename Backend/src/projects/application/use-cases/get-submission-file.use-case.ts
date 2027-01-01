import type { Readable } from 'node:stream';
import { createGunzip } from 'node:zlib';
import type { LocalFileStorageService } from '../../../actas-documents/infrastructure/storage/local-file-storage.service.js';
import type { ObjectStoragePort } from '../../../storage/domain/ports/object-storage.port.js';
import {
  canTechRespondToTask,
  isUserApprovedProjectMember,
  type ProjectActor,
  type TaskSubmissionFileItem,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectTaskNotFoundError,
  TaskSubmissionFileNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';

export class GetSubmissionFileUseCase {
  constructor(
    private readonly projectsRepository: ProjectsRepositoryPort,
    private readonly localStorage?: LocalFileStorageService,
    private readonly objectStorage?: ObjectStoragePort,
  ) {}

  async execute(
    actor: ProjectActor,
    taskId: string,
    submissionId: string,
    fileId: string,
  ): Promise<{
    readonly file: TaskSubmissionFileItem;
    readonly stream: Readable;
  }> {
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
      if (existsOutside) {
        throw new ProjectForbiddenError(
          'No tienes permisos para descargar archivos de otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(found.project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía aprobada para descargar archivos de este proyecto.',
      );
    }

    if (
      actor.role === 'TECH' &&
      !canTechRespondToTask(found.project, found.task, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No tienes permisos para descargar archivos de una tarea asignada a otro usuario.',
      );
    }

    const file = await this.projectsRepository.findSubmissionFileInTenant?.(
      found.task.id,
      submissionId.trim(),
      fileId.trim(),
      actor.tenantId,
    );
    if (!file) {
      throw new TaskSubmissionFileNotFoundError(fileId);
    }

    let rawStream: Readable;
    if (this.objectStorage) {
      const exists = await this.objectStorage.exists(
        file.storagePath,
        file.disk,
      );
      if (!exists) {
        throw new TaskSubmissionFileNotFoundError(fileId);
      }
      rawStream = await this.objectStorage.readStream(
        file.storagePath,
        file.disk,
      );
    } else if (
      this.localStorage &&
      file.disk === 'local' &&
      this.localStorage.fileExists(file.storagePath)
    ) {
      rawStream = this.localStorage.readFileStream(file.storagePath);
    } else {
      throw new TaskSubmissionFileNotFoundError(fileId);
    }

    const stream =
      file.compressionEncoding === 'gzip'
        ? rawStream.pipe(createGunzip())
        : rawStream;

    return { file, stream };
  }
}
