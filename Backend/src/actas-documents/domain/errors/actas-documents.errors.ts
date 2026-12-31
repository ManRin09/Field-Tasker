export class FolderNotFoundError extends Error {
  constructor(folderId: string) {
    super(`La carpeta "${folderId}" no fue encontrada.`);
    this.name = 'FolderNotFoundError';
  }
}

export class FileNotFoundError extends Error {
  constructor(fileId: string) {
    super(`El archivo "${fileId}" no fue encontrado.`);
    this.name = 'FileNotFoundError';
  }
}

export class DuplicateFolderNameError extends Error {
  constructor(name: string) {
    super(`Ya existe una carpeta llamada "${name}" en este nivel.`);
    this.name = 'DuplicateFolderNameError';
  }
}

export class InvalidFolderMoveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidFolderMoveError';
  }
}

export class FolderNotEmptyError extends Error {
  constructor(
    readonly childFolderCount: number,
    readonly fileCount: number,
  ) {
    super(
      'La carpeta contiene subcarpetas o archivos. Confirma el borrado recursivo para eliminar todo su contenido.',
    );
    this.name = 'FolderNotEmptyError';
  }
}

export class UnsupportedFileTypeError extends Error {
  constructor(mimeType: string) {
    super(`El tipo de archivo "${mimeType}" no está permitido.`);
    this.name = 'UnsupportedFileTypeError';
  }
}

export class FileSizeLimitExceededError extends Error {
  constructor(maxMb: number) {
    super(`El archivo excede el límite máximo permitido de ${maxMb} MB.`);
    this.name = 'FileSizeLimitExceededError';
  }
}

export class StorageQuotaExceededError extends Error {
  constructor() {
    super(
      'Se ha alcanzado el límite de almacenamiento de tu plan. Amplía tu plan o libera espacio para subir nuevos archivos.',
    );
    this.name = 'StorageQuotaExceededError';
  }
}

export class ActasProjectForbiddenError extends Error {
  constructor(
    message = 'No tienes permisos para acceder a los documentos de este proyecto.',
  ) {
    super(message);
    this.name = 'ActasProjectForbiddenError';
  }
}

export class ActasProjectNotFoundError extends Error {
  constructor(projectId: string) {
    super(`El proyecto "${projectId}" no fue encontrado.`);
    this.name = 'ActasProjectNotFoundError';
  }
}
