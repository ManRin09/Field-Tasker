import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import { SkipTransform } from '../../../core/decorators/skip-transform.decorator.js';
import { buildStreamingMulterOptions } from '../../../storage/infrastructure/storage/multer-temp-disk.config.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import type {
  DocumentFileDto,
  FolderContentsResponseDto,
  FolderItemDto,
} from '../../application/dto/actas-documents.dto.js';
import { ActasDocumentsService } from '../../application/services/actas-documents.service.js';
import {
  ActasProjectForbiddenError,
  ActasProjectNotFoundError,
  DuplicateFolderNameError,
  FileNotFoundError,
  FileSizeLimitExceededError,
  FolderNotEmptyError,
  FolderNotFoundError,
  InvalidFolderMoveError,
  StorageQuotaExceededError,
  UnsupportedFileTypeError,
} from '../../domain/errors/actas-documents.errors.js';
import {
  CreateFolderRequestDto,
  DeleteFolderQueryDto,
  ListFoldersQueryDto,
  MoveFileRequestDto,
  RenameFileRequestDto,
  UpdateFolderRequestDto,
  UploadFilesBodyDto,
} from '../dto/actas-documents-requests.dto.js';

interface UploadedMulterFile {
  readonly originalname: string;
  readonly mimetype: string;
  readonly size: number;
  readonly path?: string;
  readonly buffer?: Buffer;
}

function sanitizeHeaderFileName(fileName: string): string {
  return fileName.replace(/[\r\n"]/g, '_');
}

@Controller(['actas-y-firmas', 'api/actas-y-firmas'])
export class ActasDocumentsController {
  constructor(private readonly actasDocumentsService: ActasDocumentsService) {}

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get('folders')
  async listContents(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListFoldersQueryDto,
  ): Promise<FolderContentsResponseDto> {
    try {
      return await this.actasDocumentsService.listContents(actor.tenantId, {
        projectId: query.projectId ?? null,
        parentId: query.parentId ?? null,
      });
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Post('folders')
  @HttpCode(HttpStatus.CREATED)
  async createFolder(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: CreateFolderRequestDto,
  ): Promise<FolderItemDto> {
    try {
      return await this.actasDocumentsService.createFolder(actor, {
        name: body.name,
        parentId: body.parentId ?? null,
        projectId: body.projectId ?? null,
      });
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Patch('folders/:id')
  async updateFolder(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateFolderRequestDto,
  ): Promise<FolderItemDto> {
    try {
      return await this.actasDocumentsService.updateFolder(actor, id, {
        name: body.name,
        parentId: body.parentId,
      });
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Delete('folders/:id')
  async deleteFolder(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query() query: DeleteFolderQueryDto,
  ): Promise<{
    readonly deleted: true;
    readonly folderId: string;
    readonly deletedFoldersCount: number;
    readonly deletedFilesCount: number;
  }> {
    try {
      return await this.actasDocumentsService.deleteFolder(actor, id, {
        recursive: query.recursive === true,
      });
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Post('files')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FilesInterceptor('files', 10, buildStreamingMulterOptions(10)))
  async uploadFiles(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: UploadFilesBodyDto,
    @UploadedFiles() uploadedFiles: UploadedMulterFile[] = [],
  ): Promise<readonly DocumentFileDto[]> {
    try {
      return await this.actasDocumentsService.uploadFiles(actor, {
        projectId: body.projectId ?? null,
        folderId: body.folderId ?? null,
        title: body.title,
        taskId: body.taskId ?? null,
        files: uploadedFiles.map((file) => ({
          originalName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          tempFilePath: file.path,
          buffer: file.buffer,
        })),
      });
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @SkipTransform()
  @Get('files/:id/download')
  async downloadFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query('download') download: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    try {
      const { file, stream } =
        await this.actasDocumentsService.getFileForDownload(actor, id);
      const isAttachment =
        download === '1' || download?.toLowerCase() === 'true';
      const safeName = sanitizeHeaderFileName(file.originalName);

      res.setHeader('Content-Type', file.mimeType);
      res.setHeader(
        'Content-Disposition',
        `${isAttachment ? 'attachment' : 'inline'}; filename="${safeName}"`,
      );
      return new StreamableFile(stream);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Patch('files/:id')
  async renameFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: RenameFileRequestDto,
  ): Promise<DocumentFileDto> {
    try {
      return await this.actasDocumentsService.renameFile(actor, id, {
        title: body.title,
        originalName: body.originalName,
      });
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Patch('files/:id/move')
  async moveFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: MoveFileRequestDto,
  ): Promise<DocumentFileDto> {
    try {
      return await this.actasDocumentsService.moveFile(actor, id, {
        folderId: body.folderId ?? null,
      });
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Delete('files/:id')
  async deleteFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ readonly deleted: true; readonly fileId: string }> {
    try {
      return await this.actasDocumentsService.deleteFile(actor, id);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  private rethrowDomainError(error: unknown): never {
    if (error instanceof FolderNotFoundError || error instanceof FileNotFoundError || error instanceof ActasProjectNotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (error instanceof DuplicateFolderNameError) {
      throw new ConflictException({
        code: 'DUPLICATE_FOLDER_NAME',
        message: error.message,
      });
    }
    if (error instanceof FolderNotEmptyError) {
      throw new ConflictException({
        code: 'FOLDER_NOT_EMPTY',
        childFolderCount: error.childFolderCount,
        fileCount: error.fileCount,
        message: error.message,
      });
    }
    if (
      error instanceof InvalidFolderMoveError ||
      error instanceof UnsupportedFileTypeError ||
      error instanceof FileSizeLimitExceededError
    ) {
      throw new BadRequestException(error.message);
    }
    if (
      error instanceof StorageQuotaExceededError ||
      error instanceof ActasProjectForbiddenError
    ) {
      throw new ForbiddenException({
        code:
          error instanceof StorageQuotaExceededError
            ? 'STORAGE_QUOTA_EXCEEDED'
            : 'FORBIDDEN',
        message: error.message,
      });
    }
    throw error;
  }
}
