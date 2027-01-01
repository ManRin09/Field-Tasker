import { Module } from '@nestjs/common';
import { FileCompressionService } from './application/services/file-compression.service.js';
import { StorageSettingsService } from './application/services/storage-settings.service.js';
import { UploadPolicyValidatorService } from './application/services/upload-policy-validator.service.js';
import { OBJECT_STORAGE_PORT } from './domain/ports/object-storage.port.js';
import { LocalDiskObjectStorageAdapter } from './infrastructure/storage/local-disk-object-storage.adapter.js';
import { StorageSettingsController } from './presentation/controllers/storage-settings.controller.js';

@Module({
  controllers: [StorageSettingsController],
  providers: [
    {
      provide: OBJECT_STORAGE_PORT,
      useClass: LocalDiskObjectStorageAdapter,
    },
    StorageSettingsService,
    UploadPolicyValidatorService,
    FileCompressionService,
  ],
  exports: [
    OBJECT_STORAGE_PORT,
    StorageSettingsService,
    UploadPolicyValidatorService,
    FileCompressionService,
  ],
})
export class StorageModule {}
