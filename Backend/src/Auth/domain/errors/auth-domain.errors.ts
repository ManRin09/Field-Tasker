export class InvalidCredentialsError extends Error {
  constructor() {
    super('Correo electrónico o contraseña incorrectos.');
    this.name = 'InvalidCredentialsError';
  }
}

export class AccountInactiveError extends Error {
  constructor() {
    super('Tu cuenta de usuario está inactiva. Contacta al administrador.');
    this.name = 'AccountInactiveError';
  }
}

export class TenantInactiveError extends Error {
  constructor() {
    super(
      'La cuenta de tu empresa no tiene una suscripción activa en este momento.',
    );
    this.name = 'TenantInactiveError';
  }
}

export class AuthUserNotFoundError extends Error {
  constructor() {
    super('Usuario autenticado no encontrado.');
    this.name = 'AuthUserNotFoundError';
  }
}

export class InvalidCurrentPasswordError extends Error {
  constructor() {
    super('La contraseña actual es incorrecta.');
    this.name = 'InvalidCurrentPasswordError';
  }
}

export class PasswordReuseNotAllowedError extends Error {
  constructor() {
    super('La nueva contraseña debe ser diferente a la contraseña actual.');
    this.name = 'PasswordReuseNotAllowedError';
  }
}

export class AuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthConfigurationError';
  }
}
