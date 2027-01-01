import {
  isUserApprovedProjectMember,
  type ProjectActor,
  type ProjectRecord,
  type ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  InvalidTaskAssigneeError,
  ProjectForbiddenError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
  TaskFormValidationError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import {
  isValidIsoDateOnly,
  validateAndNormalizeFormFields,
} from '../../domain/validators/task-form.validator.js';
import type { UpdateProjectTaskInputDto } from '../dto/project.dto.js';

function parseOptionalDueDate(
  raw: string | null | undefined,
): Date | null | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (raw === null) {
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

export class UpdateProjectTaskUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    taskId: string,
    input: UpdateProjectTaskInputDto,
  ): Promise<ProjectTaskItem> {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo administradores o supervisores pueden editar tareas.',
      );
    }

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
          'No tienes permisos para editar tareas de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedProjectId);
    }

    const task = project.tasks.find((item) => item.id === normalizedTaskId);
    if (!task) {
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.applyUpdate(actor, project, task.id, input);
  }

  async executeByTaskId(
    actor: ProjectActor,
    taskId: string,
    input: UpdateProjectTaskInputDto,
  ): Promise<ProjectTaskItem> {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo administradores o supervisores pueden editar tareas.',
      );
    }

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
          'No tienes permisos para editar tareas de otra empresa.',
        );
      }
      throw new ProjectTaskNotFoundError(normalizedTaskId);
    }

    return this.applyUpdate(actor, found.project, found.task.id, input);
  }

  private async applyUpdate(
    actor: ProjectActor,
    project: ProjectRecord,
    taskId: string,
    input: UpdateProjectTaskInputDto,
  ): Promise<ProjectTaskItem> {
    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'Solo puedes editar tareas en proyectos donde tu membresía esté aprobada.',
      );
    }

    let nextAssigneeId: string | null | undefined = undefined;
    if (input.assignedToUserId !== undefined) {
      nextAssigneeId = input.assignedToUserId?.trim() || null;
      if (
        nextAssigneeId &&
        this.projectsRepository.findAssignableUserInProject
      ) {
        const assignee =
          await this.projectsRepository.findAssignableUserInProject(
            project.id,
            actor.tenantId,
            nextAssigneeId,
          );
        if (!assignee) {
          throw new InvalidTaskAssigneeError(
            'El usuario asignado no existe, está inactivo o no pertenece al proyecto.',
          );
        }
      }
    }

    const normalizedTitle =
      input.title !== undefined ? input.title.trim() : undefined;
    if (normalizedTitle !== undefined && !normalizedTitle) {
      throw new TaskFormValidationError(
        'El título de la tarea no puede quedar vacío.',
      );
    }

    const fields =
      input.fields !== undefined
        ? validateAndNormalizeFormFields(input.fields)
        : undefined;
    const dueDate = parseOptionalDueDate(input.dueDate);

    const updated = await this.projectsRepository.updateTaskInTenant?.(
      project.id,
      actor.tenantId,
      taskId,
      {
        ...(normalizedTitle !== undefined ? { title: normalizedTitle } : {}),
        ...(input.description !== undefined
          ? { description: input.description.trim() }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
        ...(nextAssigneeId !== undefined
          ? { assignedToUserId: nextAssigneeId }
          : {}),
        ...(input.clientGeneratedId !== undefined
          ? { clientGeneratedId: input.clientGeneratedId?.trim() || null }
          : {}),
        ...(fields !== undefined ? { fields } : {}),
      },
      actor.email,
    );

    if (!updated) {
      throw new ProjectTaskNotFoundError(taskId);
    }

    return updated;
  }
}
