import {
  isUserApprovedProjectMember,
  type ProjectActor,
  type ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  BulkTasksValidationError,
  type BulkTaskRowErrorDetail,
  ProjectForbiddenError,
  ProjectNotFoundError,
  TaskFormValidationError,
} from '../../domain/errors/project-domain.errors.js';
import type {
  CreateProjectTaskPersistenceInput,
  ProjectsRepositoryPort,
} from '../../domain/ports/projects.repository.port.js';
import {
  isValidIsoDateOnly,
  validateAndNormalizeFormFields,
} from '../../domain/validators/task-form.validator.js';
import type {
  BulkCreateProjectTasksInputDto,
  BulkCreateProjectTasksResponseDto,
  BulkTaskRowResultDto,
} from '../dto/project.dto.js';

function parseBulkDueDate(raw: string | null | undefined): Date | null {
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

export class CreateProjectTasksBulkUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    input: BulkCreateProjectTasksInputDto,
  ): Promise<BulkCreateProjectTasksResponseDto> {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo administradores o supervisores pueden crear tareas en lote.',
      );
    }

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
          'No tienes permisos para crear tareas en un proyecto de otra empresa.',
        );
      }
      throw new ProjectNotFoundError(normalizedProjectId);
    }

    if (
      actor.role === 'SUPERVISOR' &&
      !isUserApprovedProjectMember(project, actor.userId)
    ) {
      throw new ProjectForbiddenError(
        'Solo puedes crear tareas en proyectos donde tu membresía esté aprobada.',
      );
    }

    const rows = input.tasks ?? [];
    if (rows.length === 0) {
      throw new BulkTasksValidationError(0, [], 'El lote no contiene tareas.');
    }

    const candidateClientIds = rows
      .map((row) => row.clientGeneratedId?.trim())
      .filter((id): id is string => Boolean(id));

    const existingClientIds =
      candidateClientIds.length > 0 &&
      this.projectsRepository.findExistingTaskClientGeneratedIdsInTenant
        ? await this.projectsRepository.findExistingTaskClientGeneratedIdsInTenant(
            actor.tenantId,
            candidateClientIds,
          )
        : new Set<string>();

    const seenClientIdsInBatch = new Set<string>();
    const assigneeValidCache = new Map<string, boolean>();

    const validEntries: Array<{
      readonly index: number;
      readonly clientGeneratedId: string | null;
      readonly persistenceInput: CreateProjectTaskPersistenceInput;
    }> = [];
    const errorResults: BulkTaskRowErrorDetail[] = [];

    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const clientGeneratedId = row.clientGeneratedId?.trim() || null;

      try {
        const title = typeof row.title === 'string' ? row.title.trim() : '';
        if (!title) {
          throw new TaskFormValidationError(
            'El título de la tarea es obligatorio.',
          );
        }

        if (clientGeneratedId) {
          const normalizedKey = clientGeneratedId.toLowerCase();
          if (seenClientIdsInBatch.has(normalizedKey)) {
            throw new TaskFormValidationError(
              `clientGeneratedId "${clientGeneratedId}" está duplicado dentro del lote.`,
            );
          }
          if (existingClientIds.has(clientGeneratedId)) {
            throw new TaskFormValidationError(
              `Ya existe una tarea con clientGeneratedId "${clientGeneratedId}".`,
            );
          }
          seenClientIdsInBatch.add(normalizedKey);
        }

        const normalizedAssigneeId = row.assignedToUserId?.trim() || null;
        if (
          normalizedAssigneeId &&
          this.projectsRepository.findAssignableUserInProject
        ) {
          let isValidAssignee = assigneeValidCache.get(normalizedAssigneeId);
          if (isValidAssignee === undefined) {
            const match =
              await this.projectsRepository.findAssignableUserInProject(
                project.id,
                actor.tenantId,
                normalizedAssigneeId,
              );
            isValidAssignee = match !== null;
            assigneeValidCache.set(normalizedAssigneeId, isValidAssignee);
          }
          if (!isValidAssignee) {
            throw new TaskFormValidationError(
              `El usuario asignado "${normalizedAssigneeId}" no existe, está inactivo o no pertenece al proyecto.`,
            );
          }
        }

        const fields = validateAndNormalizeFormFields(row.fields);
        const dueDate = parseBulkDueDate(row.dueDate);

        validEntries.push({
          index,
          clientGeneratedId,
          persistenceInput: {
            title,
            description: row.description?.trim() ?? '',
            status: row.status ?? 'PENDING',
            priority: row.priority ?? 'MEDIUM',
            dueDate,
            clientGeneratedId,
            assignedToUserId: normalizedAssigneeId,
            createdByUserId: actor.userId,
            fields,
            actorName: actor.email,
          },
        });
      } catch (error) {
        const reason =
          error instanceof Error
            ? error.message
            : 'Fila inválida en el lote de tareas.';
        errorResults.push({
          index,
          status: 'error',
          clientGeneratedId,
          reason,
        });
      }
    }

    if (errorResults.length > 0 && !input.skipInvalidRows) {
      throw new BulkTasksValidationError(rows.length, errorResults);
    }

    if (validEntries.length === 0) {
      throw new BulkTasksValidationError(
        rows.length,
        errorResults,
        'Ninguna fila del lote es válida para crear.',
      );
    }

    let createdTasks: readonly ProjectTaskItem[];
    if (this.projectsRepository.createTasksBulkInTenant) {
      createdTasks = await this.projectsRepository.createTasksBulkInTenant(
        project.id,
        actor.tenantId,
        validEntries.map((entry) => entry.persistenceInput),
        actor.email,
      );
    } else {
      const fallbackCreated: ProjectTaskItem[] = [];
      for (const entry of validEntries) {
        const task = await this.projectsRepository.createTaskInTenant(
          project.id,
          actor.tenantId,
          entry.persistenceInput,
        );
        if (task) {
          fallbackCreated.push(task);
        }
      }
      createdTasks = fallbackCreated;
    }

    const createdResults: BulkTaskRowResultDto[] = validEntries.map(
      (entry, k) => ({
        index: entry.index,
        status: 'created' as const,
        taskId: createdTasks[k]?.id,
        clientGeneratedId: entry.clientGeneratedId,
      }),
    );

    const results: BulkTaskRowResultDto[] = [
      ...createdResults,
      ...errorResults,
    ].sort((a, b) => a.index - b.index);

    return {
      projectId: project.id,
      total: rows.length,
      createdCount: createdTasks.length,
      errorCount: errorResults.length,
      tasks: createdTasks,
      results,
    };
  }
}
