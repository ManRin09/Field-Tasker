export const ACTAS_MODULE_NAME = 'actas_y_firmas';
export const TASK_EVIDENCES_ROOT_FOLDER_NAME = 'Evidencias de Tareas';
export const DEFAULT_MAX_UPLOAD_MB = 10;
export const MAX_FOLDER_NAME_LENGTH = 120;

export const ALLOWED_ACTAS_MIME_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/webp',
  'image/jpeg',
  'image/png',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
]);

export function getMaxUploadBytes(): number {
  const raw = Number(process.env['MAX_UPLOAD_MB']);
  const maxMb = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_UPLOAD_MB;
  return Math.floor(maxMb * 1024 * 1024);
}

export function sanitizeFolderName(raw: string): string {
  return raw
    .replace(/[\\/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FOLDER_NAME_LENGTH);
}
