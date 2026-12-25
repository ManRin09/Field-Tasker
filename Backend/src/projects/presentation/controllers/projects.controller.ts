import {
  Body,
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
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import type {
  ProjectDetailDto,
  ProjectSummaryDto,
} from '../../application/dto/project.dto.js';
import { CreateProjectTaskUseCase } from '../../application/use-cases/create-project-task.use-case.js';
import { CreateProjectUseCase } from '../../application/use-cases/create-project.use-case.js';
import { DeleteProjectUseCase } from '../../application/use-cases/delete-project.use-case.js';
import { GetProjectDetailUseCase } from '../../application/use-cases/get-project-detail.use-case.js';
import { ListProjectsUseCase } from '../../application/use-cases/list-projects.use-case.js';
import { RotateProjectQrUseCase } from '../../application/use-cases/rotate-project-qr.use-case.js';
import { UpdateProjectUseCase } from '../../application/use-cases/update-project.use-case.js';
import { UpdateTaskStatusUseCase } from '../../application/use-cases/update-task-status.use-case.js';
import { UploadProjectEvidenceUseCase } from '../../application/use-cases/upload-project-evidence.use-case.js';
import type {
  ProjectEvidenceItem,
  ProjectTaskItem,
} from '../../domain/entities/project.entity.js';
import {
  ProjectActaNotFoundError,
  ProjectForbiddenError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import {
  CreateProjectRequestDto,
  CreateProjectTaskRequestDto,
  UpdateProjectRequestDto,
  UpdateTaskStatusRequestDto,
  UploadEvidenceRequestDto,
} from '../dto/project-requests.dto.js';

@Controller('projects')
export class ProjectsController {
  constructor(
    private readonly listProjectsUseCase: ListProjectsUseCase,
    private readonly getProjectDetailUseCase: GetProjectDetailUseCase,
    private readonly createProjectUseCase: CreateProjectUseCase,
    private readonly updateProjectUseCase: UpdateProjectUseCase,
    private readonly deleteProjectUseCase: DeleteProjectUseCase,
    private readonly createProjectTaskUseCase: CreateProjectTaskUseCase,
    private readonly updateTaskStatusUseCase: UpdateTaskStatusUseCase,
    private readonly uploadProjectEvidenceUseCase: UploadProjectEvidenceUseCase,
    private readonly rotateProjectQrUseCase: RotateProjectQrUseCase,
  ) {}

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get()
  async listProjects(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<readonly ProjectSummaryDto[]> {
    try {
      return await this.listProjectsUseCase.execute(actor);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createProject(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: CreateProjectRequestDto,
  ): Promise<ProjectDetailDto> {
    try {
      return await this.createProjectUseCase.execute(
        actor,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get(':id')
  async getProjectDetail(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ProjectDetailDto> {
    try {
      return await this.getProjectDetailUseCase.execute(actor, id);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id')
  async updateProject(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateProjectRequestDto,
  ): Promise<ProjectDetailDto> {
    try {
      return await this.updateProjectUseCase.execute(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id/settings')
  async updateProjectSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateProjectRequestDto,
  ): Promise<ProjectDetailDto> {
    try {
      return await this.updateProjectUseCase.execute(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Delete(':id')
  async deleteProject(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ readonly deleted: true; readonly projectId: string }> {
    try {
      return await this.deleteProjectUseCase.execute(actor, id);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Post(':id/qr-invite')
  @HttpCode(HttpStatus.OK)
  async rotateQrInvite(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ readonly projectId: string; readonly qrInviteCode: string }> {
    try {
      return await this.rotateProjectQrUseCase.execute(actor, id);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Post(':id/tasks')
  @HttpCode(HttpStatus.CREATED)
  async createTask(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: CreateProjectTaskRequestDto,
  ): Promise<ProjectTaskItem> {
    try {
      return await this.createProjectTaskUseCase.execute(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Patch(':id/tasks/:taskId/status')
  async updateTaskStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: UpdateTaskStatusRequestDto,
  ): Promise<ProjectTaskItem> {
    try {
      return await this.updateTaskStatusUseCase.execute(
        actor,
        id,
        taskId,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Post(':id/evidences')
  @HttpCode(HttpStatus.CREATED)
  async uploadEvidence(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UploadEvidenceRequestDto,
  ): Promise<ProjectEvidenceItem> {
    try {
      return await this.uploadProjectEvidenceUseCase.execute(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get(':id/actas/:actaId/pdf')
  async getActaPdfMeta(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('actaId') actaId: string,
  ): Promise<{
    readonly projectId: string;
    readonly actaId: string;
    readonly code: string;
    readonly title: string;
    readonly clientSignerName: string;
    readonly signedAt: string;
  }> {
    try {
      const detail = await this.getProjectDetailUseCase.execute(actor, id);
      const acta = detail.actas.find((item) => item.id === actaId);
      if (!acta) {
        throw new ProjectActaNotFoundError(actaId);
      }
      return {
        projectId: detail.id,
        actaId: acta.id,
        code: acta.code,
        title: acta.title,
        clientSignerName: acta.clientSignerName,
        signedAt: acta.signedAt,
      };
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  private rethrowDomainError(error: unknown): never {
    if (error instanceof ProjectForbiddenError) {
      throw new ForbiddenException(error.message);
    }
    if (
      error instanceof ProjectNotFoundError ||
      error instanceof ProjectTaskNotFoundError ||
      error instanceof ProjectActaNotFoundError
    ) {
      throw new NotFoundException(error.message);
    }
    throw error;
  }
}
