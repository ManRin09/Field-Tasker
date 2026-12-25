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

export class ProjectActaNotFoundError extends Error {
  constructor(actaId: string) {
    super(`El acta "${actaId}" no fue encontrada en el proyecto.`);
    this.name = 'ProjectActaNotFoundError';
  }
}
