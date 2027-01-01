export const DEFAULT_UPLOAD_SAFETY_MAX_MB = 1024; // 1 GB technical safety ceiling
export const MIN_PER_FILE_LIMIT_MB = 1;
export const MAX_PER_FILE_LIMIT_MB = 10_240; // 10 GB max configurable per-file limit
export const DEFAULT_PHOTO_COMPRESSION_QUALITY = 80;
export const PHOTO_MAX_WIDTH = 1600;

export const PHOTO_ALLOWED_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const PHOTO_ALLOWED_EXTENSIONS: ReadonlySet<string> = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
]);

export const DEFAULT_STORAGE_SETTINGS = {
  perFileLimitEnabled: false,
  perFileMaxSizeMb: null as number | null,
} as const;

export function getUploadSafetyMaxMb(): number {
  const raw = Number(process.env['UPLOAD_SAFETY_MAX_MB']);
  return Number.isFinite(raw) && raw > 0
    ? Math.floor(raw)
    : DEFAULT_UPLOAD_SAFETY_MAX_MB;
}

export function getUploadSafetyMaxBytes(): number {
  return getUploadSafetyMaxMb() * 1024 * 1024;
}
