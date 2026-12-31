import { Module } from '@nestjs/common';
import { ActasDocumentsService } from './application/services/actas-documents.service.js';
import { LocalFileStorageService } from './infrastructure/storage/local-file-storage.service.js';
import { ActasDocumentsController } from './presentation/controllers/actas-documents.controller.js';

@Module({
  controllers: [ActasDocumentsController],
  providers: [LocalFileStorageService, ActasDocumentsService],
  exports: [ActasDocumentsService],
})
export class ActasDocumentsModule {}
