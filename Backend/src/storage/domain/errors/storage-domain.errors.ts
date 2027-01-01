export class InvalidStorageSettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidStorageSettingsError';
  }
}

export class PerFileSizeLimitExceededError extends Error {
  constructor(
    readonly fileName: string,
    readonly maxSizeMb: number,
  ) {
    super(
      `El archivo "${fileName}" excede el límite por archivo configurado por tu administrador (${maxSizeMb} MB).`,
    );
    this.name = 'PerFileSizeLimitExceededError';
  }
}

export class TechnicalUploadSafetyLimitError extends Error {
  constructor(
    readonly fileName: string,
    readonly safetyMaxMb: number,
  ) {
    super(
      `El archivo "${fileName}" supera el límite técnico de seguridad del servidor (${safetyMaxMb} MB).`,
    );
    this.name = 'TechnicalUploadSafetyLimitError';
  }
}

export class PhotoFormatNotAllowedError extends Error {
  constructor(fileName: string, mimeType: string) {
    super(
      `Solo se admiten imágenes .jpg, .jpeg, .png o .webp. Archivo rechazado: "${fileName}" (${mimeType || 'desconocido'}).`,
    );
    this.name = 'PhotoFormatNotAllowedError';
  }
}

export class TenantStorageQuotaExceededError extends Error {
  constructor(
    message = 'Has alcanzado el límite de almacenamiento disponible de tu plan actual. Amplía tu plan o libera espacio para subir nuevos archivos.',
  ) {
    super(message);
    this.name = 'TenantStorageQuotaExceededError';
  }
}
