import type { Readable } from 'node:stream';
import type { StorageDiskType } from '../entities/storage-settings.entity.js';

export const OBJECT_STORAGE_PORT = Symbol('OBJECT_STORAGE_PORT');

export interface SaveObjectInput {
  readonly tenantId: string;
  readonly projectId: string | null;
  readonly originalName: string;
  readonly mimeType: string;
  readonly tempFilePath?: string;
  readonly buffer?: Buffer;
}

export interface SaveObjectResult {
  readonly storagePath: string;
  readonly disk: StorageDiskType;
}

export interface ObjectStoragePort {
  readonly activeDriver: StorageDiskType;
  saveFromFileOrBuffer(input: SaveObjectInput): Promise<SaveObjectResult>;
  exists(storagePath: string, disk: string): Promise<boolean>;
  readStream(storagePath: string, disk: string): Promise<Readable>;
  deleteObject(storagePath: string, disk: string): Promise<void>;
}
