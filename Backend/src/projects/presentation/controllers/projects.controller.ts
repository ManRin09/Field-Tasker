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
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { UserRole } from '@prisma/client';
import type { Request, Response } from 'express';
import { buildStreamingMulterOptions } from '../../../storage/infrastructure/storage/multer-temp-disk.config.js';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildAuthCookieOptions,
} from '../../../Auth/infrastructure/security/auth-cookie.util.js';
import { JwtTokenStrategy } from '../../../Auth/infrastructure/security/jwt-token.strategy.js';
import { EntitlementsService } from '../../../billing/application/services/entitlements.service.js';
import {
  FeatureFlagGuard,
  RequireFeature,
} from '../../../billing/infrastructure/guards/feature-flag.guard.js';
import { AllowExpiredSubscription } from '../../../core/decorators/allow-expired-subscription.decorator.js';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Public } from '../../../core/decorators/public.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import { QrCodeService } from '../../../project-invites/services/qr-code.service.js';
import {
  buildInviteJoinUrl,
  normalizeInviteCode,
} from '../../../project-invites/utils/invite-code.util.js';
import type {
  JoinProjectByInviteResponseDto,
  ProjectDetailDto,
  ProjectMemberLocationDto,
  ProjectSettingsDto,
  ProjectSummaryDto,
  ProjectTaskSummaryDto,
} from '../../application/dto/project.dto.js';
import { CreateProjectTaskUseCase } from '../../application/use-cases/create-project-task.use-case.js';
import { CreateProjectUseCase } from '../../application/use-cases/create-project.use-case.js';
import { DeleteProjectTaskUseCase } from '../../application/use-cases/delete-project-task.use-case.js';
import { DeleteProjectUseCase } from '../../application/use-cases/delete-project.use-case.js';
import { GetProjectDetailUseCase } from '../../application/use-cases/get-project-detail.use-case.js';
import { GetProjectSettingsUseCase } from '../../application/use-cases/get-project-settings.use-case.js';
import { JoinProjectByInviteUseCase } from '../../application/use-cases/join-project-by-invite.use-case.js';
import { ListProjectsUseCase } from '../../application/use-cases/list-projects.use-case.js';
import { ListTaskSubmissionsUseCase } from '../../application/use-cases/list-task-submissions.use-case.js';
import { ListTasksUseCase } from '../../application/use-cases/list-tasks.use-case.js';
import { ManageProjectLocationsUseCase } from '../../application/use-cases/manage-project-locations.use-case.js';
import {
  ManageProjectMembersUseCase,
  type RemoveProjectMemberResult,
  type UpdateProjectMemberActiveResult,
  type UpdateProjectMemberRoleResult,
  type UpdateProjectMemberStatusResult,
} from '../../application/use-cases/manage-project-members.use-case.js';
import { RotateProjectQrUseCase } from '../../application/use-cases/rotate-project-qr.use-case.js';
import { SubmitTaskEvidenceUseCase } from '../../application/use-cases/submit-task-evidence.use-case.js';
import { SubmitTaskFormResponseUseCase } from '../../application/use-cases/submit-task-form-response.use-case.js';
import { UpdateProjectTaskUseCase } from '../../application/use-cases/update-project-task.use-case.js';
import { UpdateProjectUseCase } from '../../application/use-cases/update-project.use-case.js';
import { UpdateTaskStatusUseCase } from '../../application/use-cases/update-task-status.use-case.js';
import { UploadProjectEvidenceUseCase } from '../../application/use-cases/upload-project-evidence.use-case.js';
import type {
  ProjectEvidenceItem,
  ProjectTaskFormResponse,
  ProjectTaskItem,
  TaskSubmissionRecord,
} from '../../domain/entities/project.entity.js';
import { ProjectActaNotFoundError } from '../../domain/errors/project-domain.errors.js';
import {
  CreateProjectRequestDto,
  CreateProjectTaskRequestDto,
  CreateTaskSubmissionRequestDto,
  JoinProjectByInviteRequestDto,
  ListProjectsQueryDto,
  ListProjectTasksQueryDto,
  ReportMemberLocationRequestDto,
  SubmitTaskFormResponseRequestDto,
  UpdateProjectMemberActiveRequestDto,
  UpdateProjectMemberRoleRequestDto,
  UpdateProjectRequestDto,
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

@Controller(['projects', 'api/projects'])
export class ProjectsController {
  constructor(
    private readonly listProjectsUseCase: ListProjectsUseCase,
    private readonly getProjectDetailUseCase: GetProjectDetailUseCase,
    private readonly createProjectUseCase: CreateProjectUseCase,
    private readonly updateProjectUseCase: UpdateProjectUseCase,
    private readonly deleteProjectUseCase: DeleteProjectUseCase,
    private readonly createProjectTaskUseCase: CreateProjectTaskUseCase,
    private readonly listTasksUseCase: ListTasksUseCase,
    private readonly updateProjectTaskUseCase: UpdateProjectTaskUseCase,
    private readonly updateTaskStatusUseCase: UpdateTaskStatusUseCase,
    private readonly submitTaskFormResponseUseCase: SubmitTaskFormResponseUseCase,
    private readonly submitTaskEvidenceUseCase: SubmitTaskEvidenceUseCase,
    private readonly listTaskSubmissionsUseCase: ListTaskSubmissionsUseCase,
    private readonly deleteProjectTaskUseCase: DeleteProjectTaskUseCase,
    private readonly uploadProjectEvidenceUseCase: UploadProjectEvidenceUseCase,
    private readonly rotateProjectQrUseCase: RotateProjectQrUseCase,
    private readonly joinProjectByInviteUseCase: JoinProjectByInviteUseCase,
    private readonly manageProjectMembersUseCase: ManageProjectMembersUseCase,
    private readonly getProjectSettingsUseCase: GetProjectSettingsUseCase,
    private readonly manageProjectLocationsUseCase: ManageProjectLocationsUseCase,
    private readonly entitlementsService: EntitlementsService,
    private readonly qrCodeService: QrCodeService,
    private readonly jwtTokenStrategy: JwtTokenStrategy,
  ) {}

  @Public()
  @Post('invites/join')
  @HttpCode(HttpStatus.CREATED)
  async joinProjectByInvite(
    @Body() body: JoinProjectByInviteRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<
    JoinProjectByInviteResponseDto & {
      readonly accessToken: string;
      readonly expiresIn: string;
    }
  > {
    try {
      const joined = await this.joinProjectByInviteUseCase.join(
        body.toApplicationDto(),
      );
      const signed = this.jwtTokenStrategy.signAccessToken({
        sub: joined.userId,
        email: joined.email,
        tenantId: joined.tenantId,
        role: joined.role,
      });
      res.cookie(
        AUTH_SESSION_COOKIE_NAME,
        signed.accessToken,
        buildAuthCookieOptions(signed.expiresIn, req),
      );
      return {
        ...joined,
        accessToken: signed.accessToken,
        expiresIn: signed.expiresIn,
      };
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get()
  async listProjects(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListProjectsQueryDto,
  ): Promise<readonly ProjectSummaryDto[]> {
    try {
      return await this.listProjectsUseCase.execute(
        actor,
        query.toApplicationDto(),
      );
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
      await this.entitlementsService.assertCanCreateProject(actor.tenantId);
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
      const detail = await this.getProjectDetailUseCase.execute(actor, id);
      if (!detail.qrInviteCode) {
        return detail;
      }
      const cleanCode = normalizeInviteCode(detail.qrInviteCode);
      const qrJoinUrl = buildInviteJoinUrl(cleanCode);
      const entitlements = await this.entitlementsService.getTenantEntitlements(
        actor.tenantId,
      );
      const qrDataUrl =
        entitlements.status === 'ACTIVE' &&
        entitlements.features.canUseQrCheckIn
          ? await this.qrCodeService.generatePngDataUrl(qrJoinUrl)
          : null;
      return {
        ...detail,
        qrInviteCode: cleanCode,
        qrJoinUrl,
        qrDataUrl,
      };
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Put(':id')
  async replaceProject(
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

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Get(':id/settings')
  async getProjectSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<ProjectSettingsDto> {
    try {
      return await this.getProjectSettingsUseCase.execute(actor, id);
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

  @Roles(UserRole.TECH, UserRole.SUPERVISOR)
  @Post(':id/locations/me')
  @HttpCode(HttpStatus.OK)
  async reportOwnLocation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: ReportMemberLocationRequestDto,
  ): Promise<ProjectMemberLocationDto> {
    try {
      return await this.manageProjectLocationsUseCase.reportOwnLocation(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Get(':id/locations')
  async listTeamLocations(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<readonly ProjectMemberLocationDto[]> {
    try {
      return await this.manageProjectLocationsUseCase.listTeamLocations(
        actor,
        id,
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id/members/:userId/approve')
  async approveMember(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<UpdateProjectMemberStatusResult> {
    try {
      return await this.manageProjectMembersUseCase.approveMember(
        actor,
        id,
        userId,
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id/members/:userId/reject')
  async rejectMember(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<UpdateProjectMemberStatusResult> {
    try {
      return await this.manageProjectMembersUseCase.rejectMember(
        actor,
        id,
        userId,
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Patch(':id/members/:userId/role')
  async updateMemberRole(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: UpdateProjectMemberRoleRequestDto,
  ): Promise<UpdateProjectMemberRoleResult> {
    try {
      return await this.manageProjectMembersUseCase.updateMemberRole(
        actor,
        id,
        userId,
        body.toApplicationDto().role,
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @AllowExpiredSubscription()
  @Roles(UserRole.ADMIN)
  @Patch(':id/members/:userId/status')
  async updateMemberActiveStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() body: UpdateProjectMemberActiveRequestDto,
  ): Promise<UpdateProjectMemberActiveResult> {
    try {
      return await this.manageProjectMembersUseCase.setMemberActiveState(
        actor,
        id,
        userId,
        body.toApplicationDto().isActive,
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN)
  @Delete(':id/members/:userId')
  async removeMember(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('userId') userId: string,
  ): Promise<RemoveProjectMemberResult> {
    try {
      return await this.manageProjectMembersUseCase.removeMember(
        actor,
        id,
        userId,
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
  @UseGuards(FeatureFlagGuard)
  @RequireFeature('canUseQrCheckIn')
  @Post(':id/qr-invite')
  @HttpCode(HttpStatus.OK)
  async rotateQrInvite(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{
    readonly projectId: string;
    readonly qrInviteCode: string;
    readonly qrJoinUrl: string;
    readonly qrDataUrl: string;
  }> {
    try {
      const rotated = await this.rotateProjectQrUseCase.execute(actor, id);
      const cleanCode = normalizeInviteCode(rotated.qrInviteCode);
      const qrJoinUrl = buildInviteJoinUrl(cleanCode);
      const qrDataUrl = await this.qrCodeService.generatePngDataUrl(qrJoinUrl);
      return {
        projectId: rotated.projectId,
        qrInviteCode: cleanCode,
        qrJoinUrl,
        qrDataUrl,
      };
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get(':id/tasks')
  async listProjectTasks(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Query() query: ListProjectTasksQueryDto,
  ): Promise<readonly ProjectTaskSummaryDto[]> {
    try {
      return await this.listTasksUseCase.executeForProject(
        actor,
        id,
        query.toApplicationDto(),
      );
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

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Patch(':id/tasks/:taskId')
  async updateTask(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: UpdateProjectTaskRequestDto,
  ): Promise<ProjectTaskItem> {
    try {
      return await this.updateProjectTaskUseCase.execute(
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
  @Put(':id/tasks/:taskId/status')
  async replaceTaskStatus(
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
  @Post(':id/tasks/:taskId/form-responses')
  @HttpCode(HttpStatus.CREATED)
  async submitTaskFormResponse(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: SubmitTaskFormResponseRequestDto,
  ): Promise<ProjectTaskFormResponse> {
    try {
      return await this.submitTaskFormResponseUseCase.execute(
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
  @Post(':id/tasks/:taskId/evidence')
  @HttpCode(HttpStatus.CREATED)
  async uploadTaskEvidence(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: UploadEvidenceRequestDto,
  ): Promise<ProjectEvidenceItem> {
    try {
      await this.entitlementsService.assertCanUploadEvidence(actor.tenantId);
      return await this.uploadProjectEvidenceUseCase.execute(actor, id, {
        ...body.toApplicationDto(),
        taskId,
      });
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Post(':id/tasks/:taskId/submissions')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(AnyFilesInterceptor(buildStreamingMulterOptions(30)))
  async submitTaskEvidence(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
    @Body() body: CreateTaskSubmissionRequestDto,
    @UploadedFiles() uploadedFiles: UploadedMulterFile[] = [],
  ): Promise<TaskSubmissionRecord> {
    try {
      return await this.submitTaskEvidenceUseCase.execute(actor, id, taskId, {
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
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get(':id/tasks/:taskId/submissions')
  async listTaskSubmissions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
  ): Promise<readonly TaskSubmissionRecord[]> {
    try {
      return await this.listTaskSubmissionsUseCase.execute(actor, id, taskId);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Delete(':id/tasks/:taskId')
  async deleteTask(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Param('taskId') taskId: string,
  ): Promise<{ readonly deleted: true; readonly taskId: string }> {
    try {
      return await this.deleteProjectTaskUseCase.execute(actor, id, taskId);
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
      await this.entitlementsService.assertCanUploadEvidence(actor.tenantId);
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
  @UseGuards(FeatureFlagGuard)
  @RequireFeature('canExportPdf')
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
    rethrowProjectDomainError(error);
  }
}
