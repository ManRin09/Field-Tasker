import {
  canTechRespondToTask,
  isUserApprovedProjectMember,
  type ProjectActor,
  type TaskSubmissionRecord,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';

export class ListTaskSubmissionsUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    taskId: string,
  ): Promise<readonly TaskSubmissionRecord[]> {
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
        throw new ProjectForbiddenError(
          'No tienes permisos para consultar evidencias de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedProjectId);
    }

    const task = project.tasks.find((item) => item.id === normalizedTaskId);
    if (!task) {
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    this.assertCanView(actor, project, task);

    return (
      (await this.projectsRepository.listTaskSubmissionsInTenant?.(
        project.id,
        actor.tenantId,
        task.id,
      )) ?? []
    );
  }

  async executeByTaskId(
    actor: ProjectActor,
    taskId: string,
  ): Promise<readonly TaskSubmissionRecord[]> {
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
          'No tienes permisos para consultar evidencias de otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    this.assertCanView(actor, found.project, found.task);

    return (
      (await this.projectsRepository.listTaskSubmissionsInTenant?.(
        found.project.id,
        actor.tenantId,
        found.task.id,
      )) ?? []
    );
  }

  private assertCanView(
    actor: ProjectActor,
    project: Parameters<typeof isUserApprovedProjectMember>[0],
    task: Parameters<typeof canTechRespondToTask>[1],
  ): void {
    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No cuentas con membresía aprobada para consultar evidencias de este proyecto.',
      );
    }

    if (
      actor.role === 'TECH' &&
      !canTechRespondToTask(project, task, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'No tienes permisos para consultar evidencias de una tarea asignada a otro usuario.',
      );
    }
  }
}
