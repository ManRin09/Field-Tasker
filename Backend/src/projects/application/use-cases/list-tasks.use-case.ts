import {
  canTechRespondToTask,
  isUserApprovedProjectMember,
  type ProjectActor,
  type ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type {
  ListProjectTasksInputDto,
  ProjectTaskSummaryDto,
} from '../dto/project.dto.js';

function applyInMemoryFilters(
  tasks: readonly ProjectTaskItem[],
  filters?: ListProjectTasksInputDto,
): readonly ProjectTaskItem[] {
  if (!filters) {
    return tasks;
  }
  const search = filters.search?.trim().toLowerCase();
  return tasks.filter((task) => {
    if (filters.status && task.status !== filters.status) {
      return false;
    }
    if (
      filters.assignedToUserId &&
      task.assignedToUserId !== filters.assignedToUserId
    ) {
      return false;
    }
    if (search) {
      const hay = `${task.title} ${task.description}`.toLowerCase();
      if (!hay.includes(search)) {
        return false;
      }
    }
    return true;
  });
}

export class ListTasksUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId?: string,
    filters?: ListProjectTasksInputDto,
  ): Promise<readonly ProjectTaskSummaryDto[]> {
    const normalizedProjectId = projectId?.trim();

    if (normalizedProjectId) {
      return this.executeForProject(actor, normalizedProjectId, filters);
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
      const filteredTasks = applyInMemoryFilters(project.tasks, filters);
      for (const task of filteredTasks) {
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

  async executeForProject(
    actor: ProjectActor,
    projectId: string,
    filters?: ListProjectTasksInputDto,
  ): Promise<readonly ProjectTaskSummaryDto[]> {
    const normalizedProjectId = projectId.trim();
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

    const sourceTasks = this.projectsRepository.listProjectTasksInTenant
      ? await this.projectsRepository.listProjectTasksInTenant(
          project.id,
          actor.tenantId,
          filters,
        )
      : applyInMemoryFilters(project.tasks, filters);

    const visibleTasks =
      actor.role === 'TECH'
        ? sourceTasks.filter((task) =>
            canTechRespondToTask(project, task, actor.userId),
          )
        : sourceTasks;

    return visibleTasks.map((task) => ({
      ...task,
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
    }));
  }
}
