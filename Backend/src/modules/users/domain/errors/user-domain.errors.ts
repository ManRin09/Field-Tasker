export class UserNotFoundError extends Error {
  constructor(userId: string) {
    super(`No se encontró el usuario "${userId}" en tu organización.`);
    this.name = 'UserNotFoundError';
  }
}

export class UserEmailAlreadyExistsError extends Error {
  constructor(email: string) {
    super(`El correo "${email}" ya está registrado.`);
    this.name = 'UserEmailAlreadyExistsError';
  }
}

export class ForbiddenUserActionError extends Error {
  constructor(
    message = 'No tienes permisos para realizar esta acción sobre usuarios.',
  ) {
    super(message);
    this.name = 'ForbiddenUserActionError';
  }
}

export class SelfDeletionNotAllowedError extends Error {
  constructor() {
    super('No puedes eliminar ni desactivar tu propia cuenta.');
    this.name = 'SelfDeletionNotAllowedError';
  }
}

export class InvalidUserUpdateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidUserUpdateError';
  }
}
