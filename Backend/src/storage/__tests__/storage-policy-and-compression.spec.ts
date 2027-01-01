import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../../core/guards/roles.guard.js';
import { SubmitTaskEvidenceUseCase } from '../../projects/application/use-cases/submit-task-evidence.use-case.js';
import type { ProjectRecord } from '../../projects/domain/entities/project.entity.js';
import { TaskFormValidationError } from '../../projects/domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../projects/domain/ports/projects.repository.port.js';
import type { PrismaService } from '../../shared/prisma/prisma.service.js';
import { FileCompressionService } from '../application/services/file-compression.service.js';
import { StorageSettingsService } from '../application/services/storage-settings.service.js';
import { UploadPolicyValidatorService } from '../application/services/upload-policy-validator.service.js';
import {
  DEFAULT_STORAGE_SETTINGS,
  getUploadSafetyMaxBytes,
} from '../domain/constants/storage-policy.constants.js';
import {
  InvalidStorageSettingsError,
  PerFileSizeLimitExceededError,
  PhotoFormatNotAllowedError,
  TechnicalUploadSafetyLimitError,
  TenantStorageQuotaExceededError,
} from '../domain/errors/storage-domain.errors.js';
import { LocalDiskObjectStorageAdapter } from '../infrastructure/storage/local-disk-object-storage.adapter.js';
import { StorageSettingsController } from '../presentation/controllers/storage-settings.controller.js';

function createRolesContext(
  handler: (...args: never[]) => unknown,
  role: UserRole,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => StorageSettingsController,
    switchToHttp: () => ({
      getRequest: () => ({
        user: {
          userId: 'user-1',
          tenantId: 'tenant-1',
          email: 'u@example.com',
          role,
        },
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('Local Storage Policies, Disk Streaming & Admin RBAC', () => {
  const validator = new UploadPolicyValidatorService();
  const compression = new FileCompressionService();
  const tempDirs: string[] = [];
  const originalUploadsDir = process.env['UPLOADS_DIR'];

  afterEach(async () => {
    if (originalUploadsDir === undefined) {
      delete process.env['UPLOADS_DIR'];
    } else {
      process.env['UPLOADS_DIR'] = originalUploadsDir;
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        await rm(dir, { recursive: true, force: true });
      }
    }
  });

  it('allows large files when perFileLimitEnabled is false and enforces available tenant quota', () => {
    const fiftyMb = 50 * 1024 * 1024;
    expect(() =>
      validator.assertFileAllowed(
        { originalName: 'plano.pdf', mimeType: 'application/pdf', sizeBytes: fiftyMb },
        'FILE',
        { perFileLimitEnabled: false, perFileMaxSizeMb: 5 },
      ),
    ).not.toThrow();

    expect(() =>
      validator.assertTenantHasSpace(BigInt(0), BigInt(100 * 1024 * 1024), fiftyMb),
    ).not.toThrow();
    expect(() =>
      validator.assertTenantHasSpace(BigInt(80 * 1024 * 1024), BigInt(100 * 1024 * 1024), fiftyMb),
    ).toThrow(TenantStorageQuotaExceededError);
  });

  it('enforces perFileMaxSizeMb ONLY when perFileLimitEnabled is true', () => {
    const settings = {
      perFileLimitEnabled: true,
      perFileMaxSizeMb: 5,
    };

    expect(() =>
      validator.assertFileAllowed(
        { originalName: 'ok.pdf', mimeType: 'application/pdf', sizeBytes: 4 * 1024 * 1024 },
        'FILE',
        settings,
      ),
    ).not.toThrow();

    expect(() =>
      validator.assertFileAllowed(
        { originalName: 'big.pdf', mimeType: 'application/pdf', sizeBytes: 6 * 1024 * 1024 },
        'FILE',
        settings,
      ),
    ).toThrow(PerFileSizeLimitExceededError);
  });

  it('enforces technical safety ceiling and always validates PHOTO formats', () => {
    const safetyBytes = getUploadSafetyMaxBytes();
    expect(() =>
      validator.assertFileAllowed(
        { originalName: 'giant.zip', mimeType: 'application/zip', sizeBytes: safetyBytes + 1 },
        'FILE',
        DEFAULT_STORAGE_SETTINGS,
        safetyBytes,
      ),
    ).toThrow(TechnicalUploadSafetyLimitError);

    expect(() =>
      validator.assertFileAllowed(
        { originalName: 'anim.gif', mimeType: 'image/gif', sizeBytes: 1024 },
        'PHOTO',
        { perFileLimitEnabled: false, perFileMaxSizeMb: null },
      ),
    ).toThrow(PhotoFormatNotAllowedError);

    expect(() =>
      validator.assertFileAllowed(
        { originalName: 'ok.webp', mimeType: 'image/webp', sizeBytes: 1024 },
        'PHOTO',
        DEFAULT_STORAGE_SETTINGS,
      ),
    ).not.toThrow();
  });

  it('optimizes PHOTO to WebP automatically when it saves space, keeps original when not, and leaves FILE untouched', async () => {
    const pngBuffer = await sharp({
      create: {
        width: 1200,
        height: 900,
        channels: 4,
        background: { r: 20, g: 100, b: 200, alpha: 1 },
      },
    })
      .png({ compressionLevel: 0 })
      .toBuffer();

    const photoResult = await compression.processFile(
      {
        originalName: 'tablero.png',
        mimeType: 'image/png',
        sizeBytes: pngBuffer.length,
        buffer: pngBuffer,
      },
      'PHOTO',
    );
    expect(photoResult.isCompressed).toBe(true);
    expect(photoResult.compressionEncoding).toBe('webp');
    expect(photoResult.mimeType).toBe('image/webp');
    expect(photoResult.originalName).toBe('tablero.webp');
    expect(photoResult.storedSizeBytes).toBeLessThan(pngBuffer.length);
    expect(photoResult.savedBytes).toBe(pngBuffer.length - photoResult.storedSizeBytes);

    const tinyWebp = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .webp({ quality: 20 })
      .toBuffer();

    const tinyResult = await compression.processFile(
      {
        originalName: 'tiny.webp',
        mimeType: 'image/webp',
        sizeBytes: tinyWebp.length,
        buffer: tinyWebp,
      },
      'PHOTO',
    );
    expect(tinyResult.isCompressed).toBe(false);
    expect(tinyResult.savedBytes).toBe(0);
    expect(tinyResult.storedSizeBytes).toBe(tinyWebp.length);

    const txtBuffer = Buffer.from('FieldTasker log line ok 1234567890\n'.repeat(200));
    const fileResult = await compression.processFile(
      { originalName: 'log.txt', mimeType: 'text/plain', sizeBytes: txtBuffer.length, buffer: txtBuffer },
      'FILE',
    );
    expect(fileResult.isCompressed).toBe(false);
    expect(fileResult.compressionEncoding).toBeNull();
    expect(fileResult.savedBytes).toBe(0);
    expect(fileResult.storedSizeBytes).toBe(txtBuffer.length);
  });

  it('validates StorageSettingsService updates and returns local driver overview without R2 config', async () => {
    let savedRow: Record<string, unknown> | null = null;
    const prismaMock = {
      tenantStorageSettings: {
        findUnique: vi.fn(async () => savedRow),
        upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => {
          savedRow = create;
          return savedRow;
        }),
      },
      tenant: {
        findUnique: vi.fn(async () => ({
          storageUsedBytes: BigInt(1000),
          storageLimitBytes: BigInt(10_000_000),
        })),
      },
    } as unknown as PrismaService;

    const service = new StorageSettingsService(prismaMock);

    const initial = await service.getOverview('t-1');
    expect(initial.settings).toEqual({
      perFileLimitEnabled: false,
      perFileMaxSizeMb: null,
    });
    expect(initial.usage).toEqual({
      storageUsedBytes: 1000,
      storageLimitBytes: 10_000_000,
      storageAvailableBytes: 9_999_000,
      storageDriver: 'local',
    });

    await expect(
      service.updateSettings('t-1', { perFileLimitEnabled: true, perFileMaxSizeMb: null }),
    ).rejects.toBeInstanceOf(InvalidStorageSettingsError);

    await expect(
      service.updateSettings('t-1', { perFileLimitEnabled: true, perFileMaxSizeMb: 0 }),
    ).rejects.toBeInstanceOf(InvalidStorageSettingsError);

    const updated = await service.updateSettings('t-1', {
      perFileLimitEnabled: true,
      perFileMaxSizeMb: 25,
    });
    expect(updated.settings).toEqual({
      perFileLimitEnabled: true,
      perFileMaxSizeMb: 25,
    });
    expect(updated.usage.storageDriver).toBe('local');
  });

  it('restricts BOTH GET and PATCH /storage/settings strictly to ADMIN via RolesGuard', () => {
    const guard = new RolesGuard(new Reflector());
    const proto = StorageSettingsController.prototype;

    expect(guard.canActivate(createRolesContext(proto.getSettings, UserRole.ADMIN))).toBe(true);
    expect(guard.canActivate(createRolesContext(proto.updateSettings, UserRole.ADMIN))).toBe(true);

    expect(() =>
      guard.canActivate(createRolesContext(proto.getSettings, UserRole.SUPERVISOR)),
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(createRolesContext(proto.getSettings, UserRole.TECH)),
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(createRolesContext(proto.updateSettings, UserRole.SUPERVISOR)),
    ).toThrow(ForbiddenException);
    expect(() =>
      guard.canActivate(createRolesContext(proto.updateSettings, UserRole.TECH)),
    ).toThrow(ForbiddenException);
  });

  it('streams temp files to local disk, reads back, deletes safely, and blocks path traversal', async () => {
    const baseDir = await mkdtemp(path.join(os.tmpdir(), 'ft-local-storage-'));
    tempDirs.push(baseDir);
    process.env['UPLOADS_DIR'] = baseDir;

    const adapter = new LocalDiskObjectStorageAdapter();
    expect(adapter.activeDriver).toBe('local');

    const srcFile = path.join(baseDir, 'source.txt');
    const payload = 'contenido streaming local';
    await writeFile(srcFile, payload, 'utf8');

    const saved = await adapter.saveFromFileOrBuffer({
      tenantId: 'tenant-a',
      projectId: 'proj-1',
      originalName: 'reporte.txt',
      mimeType: 'text/plain',
      tempFilePath: srcFile,
    });

    expect(saved.disk).toBe('local');
    expect(await adapter.exists(saved.storagePath, 'local')).toBe(true);
    expect(await adapter.exists(saved.storagePath, 'r2')).toBe(false);

    const stream = await adapter.readStream(saved.storagePath, 'local');
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk as Uint8Array));
    }
    expect(Buffer.concat(chunks).toString('utf8')).toBe(payload);

    await adapter.deleteObject(saved.storagePath, 'local');
    expect(await adapter.exists(saved.storagePath, 'local')).toBe(false);
    await expect(adapter.deleteObject(saved.storagePath, 'local')).resolves.toBeUndefined();

    await expect(adapter.readStream('../../etc/passwd', 'local')).rejects.toThrow();
  });

  it('cleans up multer temp files in finally when SubmitTaskEvidenceUseCase rejects an upload', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'ft-temp-cleanup-'));
    tempDirs.push(tempDir);
    const tempFilePath = path.join(tempDir, 'oversized.bin');
    await writeFile(tempFilePath, Buffer.alloc(1024));
    expect(existsSync(tempFilePath)).toBe(true);

    const fieldId = '11111111-1111-4111-8111-111111111111';
    const project: ProjectRecord = {
      id: 'prj-1',
      tenantId: 't-1',
      code: 'PRJ-1',
      name: 'Obra Demo',
      clientName: 'Cliente',
      description: '',
      status: 'ACTIVE',
      progressPercent: 0,
      location: { address: '', city: '', country: '', referenceNotes: '' },
      crew: [],
      pendingMembers: [],
      tasks: [
        {
          id: 'task-1',
          projectId: 'prj-1',
          title: 'Subir archivo',
          description: '',
          status: 'PENDING',
          assignedToUserId: 'admin-1',
          assignedToName: 'Admin',
          fields: [
            {
              id: fieldId,
              label: 'Adjunto',
              description: '',
              required: true,
              order: 0,
              type: 'FILE',
              config: null,
            },
          ],
          updatedAt: new Date().toISOString(),
        },
      ],
      actas: [],
      evidences: [],
      activities: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const repoMock = {
      findByIdInTenant: vi.fn(async () => project),
      existsOutsideTenant: vi.fn(async () => false),
    } as unknown as ProjectsRepositoryPort;

    const settingsServiceMock = {
      getSettings: vi.fn(async () => ({
        perFileLimitEnabled: true,
        perFileMaxSizeMb: 1,
      })),
    } as unknown as StorageSettingsService;

    const useCase = new SubmitTaskEvidenceUseCase(
      repoMock,
      undefined,
      settingsServiceMock,
    );

    await expect(
      useCase.execute(
        { userId: 'admin-1', tenantId: 't-1', role: 'ADMIN', email: 'a@ft.io' },
        'prj-1',
        'task-1',
        {
          answers: {},
          notes: '',
          files: [
            {
              fieldname: `field_${fieldId}`,
              originalName: 'muy-grande.bin',
              mimeType: 'application/octet-stream',
              sizeBytes: 2 * 1024 * 1024,
              tempFilePath,
            },
          ],
        },
      ),
    ).rejects.toBeInstanceOf(TaskFormValidationError);

    expect(existsSync(tempFilePath)).toBe(false);
    // Sanity check temp dir still exists and file is actually gone
    const tempReadAttempt = readFile(tempFilePath);
    await expect(tempReadAttempt).rejects.toThrow();
  });
});
