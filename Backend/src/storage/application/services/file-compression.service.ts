import { randomUUID } from 'node:crypto';
import { stat, unlink } from 'node:fs/promises';
import * as path from 'node:path';
import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import {
  DEFAULT_PHOTO_COMPRESSION_QUALITY,
  PHOTO_MAX_WIDTH,
} from '../../domain/constants/storage-policy.constants.js';
import type {
  IncomingUploadFile,
  ProcessedUploadFile,
} from '../../domain/entities/storage-settings.entity.js';
import { getMulterTempDir } from '../../infrastructure/storage/multer-temp-disk.config.js';

function replaceExtensionWithWebp(originalName: string): string {
  const base = path.basename(originalName, path.extname(originalName));
  return `${base || 'imagen'}.webp`;
}

async function tryUnlink(filePath: string): Promise<void> {
  await unlink(filePath).catch(() => undefined);
}

@Injectable()
export class FileCompressionService {
  async processFile(
    file: IncomingUploadFile,
    kind: 'PHOTO' | 'FILE',
  ): Promise<ProcessedUploadFile> {
    const cleanupPaths: string[] = [];
    if (file.tempFilePath) {
      cleanupPaths.push(file.tempFilePath);
    }

    const passthrough: ProcessedUploadFile = {
      tempFilePath: file.tempFilePath,
      buffer: file.buffer,
      originalName: file.originalName,
      mimeType: file.mimeType || 'application/octet-stream',
      originalSizeBytes: file.sizeBytes,
      storedSizeBytes: file.sizeBytes,
      savedBytes: 0,
      isCompressed: false,
      compressionEncoding: null,
      cleanupPaths,
    };

    if (file.sizeBytes <= 0 || kind !== 'PHOTO') {
      return passthrough;
    }

    return this.compressPhoto(file, cleanupPaths, passthrough);
  }

  private async compressPhoto(
    file: IncomingUploadFile,
    cleanupPaths: string[],
    passthrough: ProcessedUploadFile,
  ): Promise<ProcessedUploadFile> {
    const quality = DEFAULT_PHOTO_COMPRESSION_QUALITY;

    if (file.tempFilePath) {
      const outputPath = path.join(
        getMulterTempDir(),
        `${randomUUID()}.webp`,
      );
      try {
        await sharp(file.tempFilePath)
          .rotate()
          .resize({ width: PHOTO_MAX_WIDTH, withoutEnlargement: true })
          .webp({ quality })
          .toFile(outputPath);

        const outputStats = await stat(outputPath);
        if (outputStats.size > 0 && outputStats.size < file.sizeBytes) {
          cleanupPaths.push(outputPath);
          return {
            tempFilePath: outputPath,
            originalName: replaceExtensionWithWebp(file.originalName),
            mimeType: 'image/webp',
            originalSizeBytes: file.sizeBytes,
            storedSizeBytes: outputStats.size,
            savedBytes: file.sizeBytes - outputStats.size,
            isCompressed: true,
            compressionEncoding: 'webp',
            cleanupPaths,
          };
        }

        await tryUnlink(outputPath);
        return passthrough;
      } catch {
        await tryUnlink(outputPath);
        return passthrough;
      }
    }

    if (file.buffer) {
      try {
        const compressed = await sharp(file.buffer)
          .rotate()
          .resize({ width: PHOTO_MAX_WIDTH, withoutEnlargement: true })
          .webp({ quality })
          .toBuffer();

        if (compressed.length > 0 && compressed.length < file.sizeBytes) {
          return {
            buffer: compressed,
            originalName: replaceExtensionWithWebp(file.originalName),
            mimeType: 'image/webp',
            originalSizeBytes: file.sizeBytes,
            storedSizeBytes: compressed.length,
            savedBytes: file.sizeBytes - compressed.length,
            isCompressed: true,
            compressionEncoding: 'webp',
            cleanupPaths,
          };
        }
        return passthrough;
      } catch {
        return passthrough;
      }
    }

    return passthrough;
  }
}
