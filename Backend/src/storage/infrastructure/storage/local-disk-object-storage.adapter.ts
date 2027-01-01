import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Injectable } from '@nestjs/common';
import type { StorageDiskType } from '../../domain/entities/storage-settings.entity.js';
import type {
  ObjectStoragePort,
  SaveObjectInput,
  SaveObjectResult,
} from '../../domain/ports/object-storage.port.js';

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'default';
}

function extractSafeExtension(originalName: string): string {
  const ext = path.extname(originalName).toLowerCase();
  return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : '';
}

@Injectable()
export class LocalDiskObjectStorageAdapter implements ObjectStoragePort {
  readonly activeDriver: StorageDiskType = 'local';
  private readonly baseDir: string;

  constructor() {
    this.baseDir = path.resolve(
      process.env['UPLOADS_DIR']?.trim() ||
        path.resolve(process.cwd(), 'uploads'),
    );
  }

  async saveFromFileOrBuffer(
    input: SaveObjectInput,
  ): Promise<SaveObjectResult> {
    const safeTenant = sanitizeSegment(input.tenantId);
    const safeProject = sanitizeSegment(input.projectId ?? 'general');
    const objectName = `${randomUUID()}${extractSafeExtension(input.originalName)}`;
    const relativePath = path.posix.join(safeTenant, safeProject, objectName);

    const absolutePath = this.resolveSafeLocalPath(relativePath);
    await mkdir(path.dirname(absolutePath), { recursive: true });

    if (input.tempFilePath) {
      await pipeline(
        createReadStream(input.tempFilePath),
        createWriteStream(absolutePath),
      );
    } else {
      await writeFile(absolutePath, input.buffer ?? Buffer.alloc(0));
    }

    return { storagePath: relativePath, disk: 'local' };
  }

  async exists(storagePath: string, disk: string): Promise<boolean> {
    if (disk !== 'local') {
      return false;
    }

    try {
      const absolutePath = this.resolveSafeLocalPath(storagePath);
      return existsSync(absolutePath);
    } catch {
      return false;
    }
  }

  async readStream(storagePath: string, disk: string): Promise<Readable> {
    if (disk !== 'local') {
      throw new Error(`Disco de almacenamiento no soportado: ${disk}`);
    }

    const absolutePath = this.resolveSafeLocalPath(storagePath);
    return createReadStream(absolutePath);
  }

  async deleteObject(storagePath: string, disk: string): Promise<void> {
    if (disk !== 'local') {
      return;
    }

    try {
      const absolutePath = this.resolveSafeLocalPath(storagePath);
      await unlink(absolutePath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code !== 'ENOENT') {
        throw error;
      }
    }
  }

  private resolveSafeLocalPath(storagePath: string): string {
    const normalized = storagePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const resolved = path.resolve(this.baseDir, normalized);
    if (
      resolved !== this.baseDir &&
      !resolved.startsWith(`${this.baseDir}${path.sep}`)
    ) {
      throw new Error(
        'Ruta de archivo fuera del directorio de almacenamiento.',
      );
    }
    return resolved;
  }
}
