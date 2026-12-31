import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, type ReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { Injectable } from '@nestjs/common';

export interface SaveLocalFileInput {
  readonly tenantId: string;
  readonly projectId: string | null;
  readonly originalName: string;
  readonly buffer: Buffer;
}

export interface SaveLocalFileResult {
  readonly storagePath: string;
  readonly disk: 'local';
}

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
}

function extractSafeExtension(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : '';
}

@Injectable()
export class LocalFileStorageService {
  private readonly baseDir: string;

  constructor() {
    this.baseDir = path.resolve(
      process.env['UPLOADS_DIR']?.trim() || path.resolve(process.cwd(), 'uploads'),
    );
  }

  async saveFile(input: SaveLocalFileInput): Promise<SaveLocalFileResult> {
    const safeTenant = sanitizeSegment(input.tenantId);
    const safeProject = sanitizeSegment(input.projectId ?? 'general');
    const fileName = `${randomUUID()}${extractSafeExtension(input.originalName)}`;
    const relativePath = path.posix.join(safeTenant, safeProject, fileName);
    const absolutePath = this.resolveSafePath(relativePath);

    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, input.buffer);

    return {
      storagePath: relativePath,
      disk: 'local',
    };
  }

  fileExists(storagePath: string): boolean {
    try {
      const absolutePath = this.resolveSafePath(storagePath);
      return existsSync(absolutePath);
    } catch {
      return false;
    }
  }

  readFileStream(storagePath: string): ReadStream {
    const absolutePath = this.resolveSafePath(storagePath);
    return createReadStream(absolutePath);
  }

  async deleteFile(storagePath: string): Promise<void> {
    try {
      const absolutePath = this.resolveSafePath(storagePath);
      await unlink(absolutePath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code !== 'ENOENT') {
        throw error;
      }
    }
  }

  private resolveSafePath(storagePath: string): string {
    const normalized = storagePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const resolved = path.resolve(this.baseDir, normalized);
    if (
      resolved !== this.baseDir &&
      !resolved.startsWith(`${this.baseDir}${path.sep}`)
    ) {
      throw new Error('Ruta de archivo fuera del directorio de almacenamiento.');
    }
    return resolved;
  }
}
