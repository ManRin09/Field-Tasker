import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { buildStreamingMulterOptions } from '../../../storage/infrastructure/storage/multer-temp-disk.config.js';
import { EntitlementsService } from '../../../billing/application/services/entitlements.service.js';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import { SkipTransform } from '../../../core/decorators/skip-transform.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import type {
  ProjectTaskSummaryDto,
  TaskDetailDto,
} from '../../application/dto/project.dto.js';
import { CreateProjectTaskUseCase } from '../../application/use-cases/create-project-task.use-case.js';
import { DeleteProjectTaskUseCase } from '../../application/use-cases/delete-project-task.use-case.js';
import { GetSubmissionFileUseCase } from '../../application/use-cases/get-submission-file.use-case.js';
import { GetTaskDetailUseCase } from '../../application/use-cases/get-task-detail.use-case.js';
import { ListTaskSubmissionsUseCase } from '../../application/use-cases/list-task-submissions.use-case.js';
import { ListTasksUseCase } from '../../application/use-cases/list-tasks.use-case.js';
import { SubmitTaskEvidenceUseCase } from '../../application/use-cases/submit-task-evidence.use-case.js';
import { SubmitTaskFormResponseUseCase } from '../../application/use-cases/submit-task-form-response.use-case.js';
import { UpdateProjectTaskUseCase } from '../../application/use-cases/update-project-task.use-case.js';
import { UpdateTaskStatusUseCase } from '../../application/use-cases/update-task-status.use-case.js';
import { UploadProjectEvidenceUseCase } from '../../application/use-cases/upload-project-evidence.use-case.js';
import type {
  ProjectEvidenceItem,
  ProjectTaskFormResponse,
  ProjectTaskItem,
  TaskSubmissionRecord,
} from '../../domain/entities/project.entity.js';
import {
  CreateTaskStandaloneRequestDto,
  CreateTaskSubmissionRequestDto,
  ListTasksQueryDto,
  SubmitTaskFormResponseRequestDto,
  UpdateProjectTaskRequestDto,
  UpdateTaskStatusRequestDto,
  UploadEvidenceRequestDto,
} from '../dto/project-requests.dto.js';
import { parseSubmissionAnswers } from '../dto/task-form-requests.dto.js';
import { rethrowProjectDomainError } from './project-http-error.util.js';

interface UploadedMulterFile {
  readonly fieldname: string;
  readonly originalname: string;
  readonly mimetype: string;
  readonly size: number;
  readonly path?: string;
  readonly buffer?: Buffer;
}

function sanitizeHeaderFileName(fileName: string): string {
  return fileName.replace(/[\r\n"]/g, '_');
}

@Controller(['tasks', 'api/tasks'])
export class TasksController {
  constructor(
    private readonly listTasksUseCase: ListTasksUseCase,
    private readonly getTaskDetailUseCase: GetTaskDetailUseCase,
    private readonly createProjectTaskUseCase: CreateProjectTaskUseCase,
    private readonly updateProjectTaskUseCase: UpdateProjectTaskUseCase,
    private readonly updateTaskStatusUseCase: UpdateTaskStatusUseCase,
    private readonly submitTaskFormResponseUseCase: SubmitTaskFormResponseUseCase,
    private readonly submitTaskEvidenceUseCase: SubmitTaskEvidenceUseCase,
    private readonly listTaskSubmissionsUseCase: ListTaskSubmissionsUseCase,
    private readonly getSubmissionFileUseCase: GetSubmissionFileUseCase,
    private readonly uploadProjectEvidenceUseCase: UploadProjectEvidenceUseCase,
    private readonly deleteProjectTaskUseCase: DeleteProjectTaskUseCase,
    private readonly entitlementsService: EntitlementsService,
  ) {}

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get()
  async listTasks(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListTasksQueryDto,
  ): Promise<readonly ProjectTaskSummaryDto[]> {
    try {
      return await this.listTasksUseCase.execute(actor, query.projectId);
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createTask(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: CreateTaskStandaloneRequestDto,
  ): Promise<ProjectTaskItem> {
    try {
      return await this.createProjectTaskUseCase.execute(
        actor,
        body.projectId,
        body.toApplicationDto(),
      );
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get(':id')
  async getTaskDetail(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<TaskDetailDto> {
    try {
      return await this.getTaskDetailUseCase.execute(actor, id);
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Patch(':id')
  async updateTask(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateProjectTaskRequestDto,
  ): Promise<ProjectTaskItem> {
    try {
      return await this.updateProjectTaskUseCase.executeByTaskId(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Patch(':id/status')
  async updateTaskStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateTaskStatusRequestDto,
  ): Promise<ProjectTaskItem> {
    try {
      return await this.updateTaskStatusUseCase.executeByTaskId(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Put(':id/status')
  async replaceTaskStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateTaskStatusRequestDto,
  ): Promise<ProjectTaskItem> {
    try {
      return await this.updateTaskStatusUseCase.executeByTaskId(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Post(':id/submissions')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(AnyFilesInterceptor(buildStreamingMulterOptions(30)))
  async submitEvidence(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: CreateTaskSubmissionRequestDto,
    @UploadedFiles() uploadedFiles: UploadedMulterFile[] = [],
  ): Promise<TaskSubmissionRecord> {
    try {
      return await this.submitTaskEvidenceUseCase.executeByTaskId(actor, id, {
        answers: parseSubmissionAnswers(body.answers),
        notes: body.notes,
        clientGeneratedId: body.clientGeneratedId,
        files: uploadedFiles.map((file) => ({
          fieldname: file.fieldname,
          originalName: file.originalname,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          tempFilePath: file.path,
          buffer: file.buffer,
        })),
      });
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get(':id/submissions')
  async listSubmissions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<readonly TaskSubmissionRecord[]> {
    try {
      return await this.listTaskSubmissionsUseCase.executeByTaskId(actor, id);
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @SkipTransform()
  @Get(':id/submissions/:submissionId/files/:fileId')
  async downloadSubmissionFile(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('submissionId') submissionId: string,
    @Param('fileId') fileId: string,
    @Query('download') download: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    try {
      const { file, stream } = await this.getSubmissionFileUseCase.execute(
        actor,
        id,
        submissionId,
        fileId,
      );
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
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Post(':id/form-responses')
  @HttpCode(HttpStatus.CREATED)
  async submitFormResponse(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: SubmitTaskFormResponseRequestDto,
  ): Promise<ProjectTaskFormResponse> {
    try {
      return await this.submitTaskFormResponseUseCase.executeByTaskId(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Post(':id/evidence')
  @HttpCode(HttpStatus.CREATED)
  async uploadEvidence(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UploadEvidenceRequestDto,
  ): Promise<ProjectEvidenceItem> {
    try {
      await this.entitlementsService.assertCanUploadEvidence(actor.tenantId);
      return await this.uploadProjectEvidenceUseCase.executeForTask(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Delete(':id')
  async deleteTask(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ readonly deleted: true; readonly taskId: string }> {
    try {
      return await this.deleteProjectTaskUseCase.executeByTaskId(actor, id);
    } catch (error) {
      rethrowProjectDomainError(error);
    }
  }
}
