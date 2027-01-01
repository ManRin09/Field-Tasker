import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module.js';
import { ActasDocumentsService } from './application/services/actas-documents.service.js';
import { LocalFileStorageService } from './infrastructure/storage/local-file-storage.service.js';
import { ActasDocumentsController } from './presentation/controllers/actas-documents.controller.js';

@Module({
  imports: [StorageModule],
  controllers: [ActasDocumentsController],
  providers: [LocalFileStorageService, ActasDocumentsService],
  exports: [ActasDocumentsService, LocalFileStorageService],
})
export class ActasDocumentsModule {}
