import type { StorageSettingsService } from '../../../storage/application/services/storage-settings.service.js';
import {
  canTechRespondToTask,
  isUserApprovedProjectMember,
  type ProjectActor,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectTaskNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type { TaskDetailDto } from '../dto/project.dto.js';

export class GetTaskDetailUseCase {
  constructor(
    private readonly projectsRepository: ProjectsRepositoryPort,
    private readonly storageSettingsService?: StorageSettingsService,
  ) {}

  async execute(actor: ProjectActor, taskId: string): Promise<TaskDetailDto> {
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
          'No tienes permisos para acceder a una tarea de otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(found.project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía aprobada para consultar tareas de este proyecto.',
      );
    }

    if (
      actor.role === 'TECH' &&
      !canTechRespondToTask(found.project, found.task, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No tienes permisos para consultar una tarea asignada a otro usuario.',
      );
    }

    const storagePolicy = this.storageSettingsService
      ? await this.storageSettingsService.getSettings(actor.tenantId)
      : undefined;

    return {
      ...found.task,
      projectId: found.project.id,
      projectCode: found.project.code,
      projectName: found.project.name,
      fields: found.task.fields ?? [],
      submissionsCount: found.task.submissionsCount ?? 0,
      ...(storagePolicy ? { storagePolicy } : {}),
      ...(found.project.settings
        ? { projectSettings: found.project.settings }
        : {}),
    };
  }
}
