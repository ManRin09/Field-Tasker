import {
  isUserApprovedProjectMember,
  type ProjectActor,
  type ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  InvalidTaskAssigneeError,
  ProjectForbiddenError,
  ProjectNotFoundError,
  TaskFormValidationError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import {
  isValidIsoDateOnly,
  validateAndNormalizeFormFields,
} from '../../domain/validators/task-form.validator.js';
import type { CreateProjectTaskInputDto } from '../dto/project.dto.js';

function parseDueDate(raw: string | null | undefined): Date | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (isValidIsoDateOnly(trimmed)) {
    return new Date(`${trimmed}T00:00:00.000Z`);
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new TaskFormValidationError(
      'La fecha límite debe tener un formato válido (YYYY-MM-DD).',
    );
  }
  return parsed;
}

export class CreateProjectTaskUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    input: CreateProjectTaskInputDto,
  ): Promise<ProjectTaskItem> {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo administradores o supervisores pueden crear tareas en el proyecto.',
      );
    }

    const normalizedId = projectId.trim();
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

    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'Solo puedes crear tareas en proyectos donde tu membresía esté aprobada.',
      );
    }

    const normalizedAssigneeId = input.assignedToUserId?.trim() || null;
    if (
      normalizedAssigneeId &&
      this.projectsRepository.findAssignableUserInProject
    ) {
      const assignee =
        await this.projectsRepository.findAssignableUserInProject(
          project.id,
          actor.tenantId,
          normalizedAssigneeId,
        );
      if (!assignee) {
        throw new InvalidTaskAssigneeError(
          'El usuario asignado no existe, está inactivo o no pertenece al proyecto.',
        );
      }
    }

    const fields = validateAndNormalizeFormFields(input.fields);
    const dueDate = parseDueDate(input.dueDate);

    const task = await this.projectsRepository.createTaskInTenant(
      project.id,
      actor.tenantId,
      {
        title: input.title.trim(),
        description: input.description?.trim() ?? '',
        status: input.status ?? 'PENDING',
        priority: input.priority ?? 'MEDIUM',
        dueDate,
        clientGeneratedId: input.clientGeneratedId?.trim() || null,
        assignedToUserId: normalizedAssigneeId,
        createdByUserId: actor.userId,
        fields,
        actorName: actor.email,
      },
    );

    if (!task) {
      throw new ProjectNotFoundError(normalizedId);
    }

    return task;
  }
}
