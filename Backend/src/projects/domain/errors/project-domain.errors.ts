export class ProjectNotFoundError extends Error {
  constructor(projectId: string) {
    super(`El proyecto "${projectId}" no fue encontrado.`);
    this.name = 'ProjectNotFoundError';
  }
}

export class ProjectForbiddenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectForbiddenError';
  }
}

export class ProjectTaskNotFoundError extends Error {
  constructor(taskId: string) {
    super(`La tarea "${taskId}" no fue encontrada en el proyecto.`);
    this.name = 'ProjectTaskNotFoundError';
  }
}

export class InvalidTaskStatusTransitionError extends Error {
  constructor(from: string, to: string) {
    super(
      `Transición de estado inválida: no se puede cambiar una tarea de "${from}" a "${to}".`,
    );
    this.name = 'InvalidTaskStatusTransitionError';
  }
}

export class ProjectActaNotFoundError extends Error {
  constructor(actaId: string) {
    super(`El acta "${actaId}" no fue encontrada en el proyecto.`);
    this.name = 'ProjectActaNotFoundError';
  }
}

export class ProjectInviteNotFoundError extends Error {
  constructor(code: string) {
    super(
      `El código de invitación o placa "${code}" no es válido o ha expirado.`,
    );
    this.name = 'ProjectInviteNotFoundError';
  }
}

export class InviteEmailAlreadyRegisteredError extends Error {
  constructor(email: string) {
    super(`El correo "${email}" ya pertenece a una cuenta registrada.`);
    this.name = 'InviteEmailAlreadyRegisteredError';
  }
}

export class InviteTenantInactiveError extends Error {
  constructor() {
    super(
      'La empresa propietaria de esta invitación no tiene una suscripción activa.',
    );
    this.name = 'InviteTenantInactiveError';
  }
}

export class ProjectMemberNotFoundError extends Error {
  constructor(userId: string) {
    super(`El miembro "${userId}" no fue encontrado en este proyecto.`);
    this.name = 'ProjectMemberNotFoundError';
  }
}

export class TaskFormValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaskFormValidationError';
  }
}

export class InvalidTaskAssigneeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTaskAssigneeError';
  }
}

export class TaskStorageQuotaExceededError extends Error {
  constructor(
    message = 'Has alcanzado el límite de almacenamiento de tu plan actual. Amplía tu plan o libera espacio para subir nuevos archivos.',
  ) {
    super(message);
    this.name = 'TaskStorageQuotaExceededError';
  }
}

export class TaskSubmissionFileNotFoundError extends Error {
  constructor(fileId: string) {
    super(`El archivo de evidencia "${fileId}" no fue encontrado.`);
    this.name = 'TaskSubmissionFileNotFoundError';
  }
}

export class DuplicateClientGeneratedIdError extends Error {
  constructor(clientGeneratedId: string) {
    super(
      `Ya existe un registro con el identificador cliente "${clientGeneratedId}".`,
    );
    this.name = 'DuplicateClientGeneratedIdError';
  }
}

export interface BulkTaskRowErrorDetail {
  readonly index: number;
  readonly status: 'error';
  readonly clientGeneratedId: string | null;
  readonly reason: string;
}

export class BulkTasksValidationError extends Error {
  constructor(
    readonly total: number,
    readonly results: readonly BulkTaskRowErrorDetail[],
    message?: string,
  ) {
    super(
      message ??
        `El lote contiene ${results.length} fila(s) con error de ${total}. No se creó ninguna tarea.`,
    );
    this.name = 'BulkTasksValidationError';
  }
}
