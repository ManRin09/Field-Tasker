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
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { EntitlementsService } from '../../../billing/application/services/entitlements.service.js';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import type { ProjectTaskSummaryDto } from '../../application/dto/project.dto.js';
import { CreateProjectTaskUseCase } from '../../application/use-cases/create-project-task.use-case.js';
import { DeleteProjectTaskUseCase } from '../../application/use-cases/delete-project-task.use-case.js';
import { ListTasksUseCase } from '../../application/use-cases/list-tasks.use-case.js';
import { SubmitTaskFormResponseUseCase } from '../../application/use-cases/submit-task-form-response.use-case.js';
import { UpdateTaskStatusUseCase } from '../../application/use-cases/update-task-status.use-case.js';
import { UploadProjectEvidenceUseCase } from '../../application/use-cases/upload-project-evidence.use-case.js';
import type {
  ProjectEvidenceItem,
  ProjectTaskFormResponse,
  ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  CreateTaskStandaloneRequestDto,
  ListTasksQueryDto,
  SubmitTaskFormResponseRequestDto,
  UpdateTaskStatusRequestDto,
  UploadEvidenceRequestDto,
} from '../dto/project-requests.dto.js';
import { rethrowProjectDomainError } from './project-http-error.util.js';

@Controller(['tasks', 'api/tasks'])
export class TasksController {
  constructor(
    private readonly listTasksUseCase: ListTasksUseCase,
    private readonly createProjectTaskUseCase: CreateProjectTaskUseCase,
    private readonly updateTaskStatusUseCase: UpdateTaskStatusUseCase,
    private readonly submitTaskFormResponseUseCase: SubmitTaskFormResponseUseCase,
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

  @Roles(UserRole.ADMIN)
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
