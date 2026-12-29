import {
  canTechRespondToTask,
  isUserApprovedProjectMember,
  type ProjectActor,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type { ProjectTaskSummaryDto } from '../dto/project.dto.js';

export class ListTasksUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId?: string,
  ): Promise<readonly ProjectTaskSummaryDto[]> {
    const normalizedProjectId = projectId?.trim();

    if (normalizedProjectId) {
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
          throw new ProjectForbiddenError(
            'No tienes permisos para consultar tareas de otra empresa.',
          );
        }
        throw new ProjectNotFoundError(normalizedProjectId);
      }

      if (
        (actor.role === 'SUPERVISOR' || actor.role === 'TECH') &&
        !isUserApprovedProjectMember(project, actor.userId)
      ) {
        throw new ProjectForbiddenError(
          'No cuentas con membresía aprobada para consultar tareas de este proyecto.',
        );
      }

      const visibleTasks =
        actor.role === 'TECH'
          ? project.tasks.filter((task) =>
              canTechRespondToTask(project, task, actor.userId),
            )
          : project.tasks;

      return visibleTasks.map((task) => ({
        ...task,
        projectId: project.id,
        projectCode: project.code,
        projectName: project.name,
      }));
    }

    const projects = await this.projectsRepository.listByTenant(actor.tenantId);
    const items: ProjectTaskSummaryDto[] = [];

    for (const project of projects) {
      if (
        (actor.role === 'SUPERVISOR' || actor.role === 'TECH') &&
        !isUserApprovedProjectMember(project, actor.userId)
      ) {
        continue;
      }
      for (const task of project.tasks) {
        if (
          actor.role === 'TECH' &&
          !canTechRespondToTask(project, task, actor.userId)
        ) {
          continue;
        }
        items.push({
          ...task,
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
        });
      }
    }

    return items;
  }
}
