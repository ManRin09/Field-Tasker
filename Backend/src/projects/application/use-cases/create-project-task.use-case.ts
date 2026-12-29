import {
  isUserApprovedProjectMember,
  type ProjectActor,
  type ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type { CreateProjectTaskInputDto } from '../dto/project.dto.js';

export class CreateProjectTaskUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    input: CreateProjectTaskInputDto,
  ): Promise<ProjectTaskItem> {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo administradores o supervisores pueden asignar tareas en el proyecto.',
      );
    }

    const normalizedId = projectId.trim();
    if (actor.role === 'SUPERVISOR') {
      const project = await this.projectsRepository.findByIdInTenant(
        normalizedId,
        actor.tenantId,
      );
      if (!project) {
        const existsOutside = await this.projectsRepository.existsOutsideTenant(
          normalizedId,
          actor.tenantId,
        );
        if (existsOutside) {
          throw new ProjectForbiddenError(
            'No tienes permisos para crear tareas en un proyecto de otra empresa.',
          );
        }
        throw new ProjectNotFoundError(normalizedId);
      }
      if (!isUserApprovedProjectMember(project, actor.userId)) {
        throw new ProjectForbiddenError(
          'Solo puedes asignar tareas en proyectos donde tu membresía esté aprobada.',
        );
      }
    }

    const task = await this.projectsRepository.createTaskInTenant(
      normalizedId,
      actor.tenantId,
      {
        title: input.title.trim(),
        description: input.description?.trim() ?? '',
        assignedToUserId: input.assignedToUserId?.trim() || null,
        actorName: actor.email,
      },
    );

    if (!task) {
      const existsOutside = await this.projectsRepository.existsOutsideTenant(
        normalizedId,
        actor.tenantId,
      );
      if (existsOutside) {
        throw new ProjectForbiddenError(
          'No tienes permisos para crear tareas en un proyecto de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedId);
    }

    return task;
  }
}
