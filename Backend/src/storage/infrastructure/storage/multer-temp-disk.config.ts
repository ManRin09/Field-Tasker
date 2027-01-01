import { mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { getUploadSafetyMaxBytes } from '../../domain/constants/storage-policy.constants.js';

export function getMulterTempDir(): string {
  const dir = path.join(os.tmpdir(), 'fieldtasker-uploads');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function buildStreamingMulterOptions(maxFiles = 30): {
  dest: string;
  limits: {
    fileSize: number;
    files: number;
  };
} {
  return {
    dest: getMulterTempDir(),
    limits: {
      fileSize: getUploadSafetyMaxBytes(),
      files: maxFiles,
    },
  };
}

export async function cleanupTempFilePaths(
  paths: readonly (string | undefined | null)[],
): Promise<void> {
  const unique = Array.from(
    new Set(paths.filter((p): p is string => typeof p === 'string' && p.length > 0)),
  );
  await Promise.allSettled(unique.map((filePath) => unlink(filePath)));
}
