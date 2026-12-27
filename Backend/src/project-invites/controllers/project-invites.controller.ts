import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import { CurrentUser } from '../../core/decorators/current-user.decorator.js';
import { Public } from '../../core/decorators/public.decorator.js';
import { Roles } from '../../core/decorators/roles.decorator.js';
import { SkipTransform } from '../../core/decorators/skip-transform.decorator.js';
import type { AuthenticatedUser } from '../../core/types/authenticated-user.type.js';
import {
  CreateProjectInviteDto,
  GetInviteQrQueryDto,
  GetInviteStatusQueryDto,
  ListProjectInvitesQueryDto,
  PreviewProjectInviteQueryDto,
  RedeemProjectInviteDto,
} from '../dto/project-invite-requests.dto.js';
import { QrPlanGuard } from '../guards/qr-plan.guard.js';
import {
  ProjectInvitesService,
  type InvitePreviewResponseDto,
  type InviteStatusResponseDto,
  type LegacyInviteResolveDto,
  type ProjectInviteResponseDto,
  type RedeemInviteResponseDto,
} from '../services/project-invites.service.js';

@Controller(['projects', 'api/projects'])
export class ProjectInvitesController {
  constructor(private readonly projectInvitesService: ProjectInvitesService) {}

  @Public()
  @Get('invites/preview')
  async previewInvite(
    @Query() query: PreviewProjectInviteQueryDto,
  ): Promise<InvitePreviewResponseDto> {
    return this.projectInvitesService.previewInvite(query.code);
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Get('invites/status')
  async getInviteStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: GetInviteStatusQueryDto,
  ): Promise<InviteStatusResponseDto> {
    return this.projectInvitesService.getInviteStatus(actor, query);
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR, UserRole.TECH)
  @Post('invites/redeem')
  @HttpCode(HttpStatus.OK)
  async redeemInvite(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: RedeemProjectInviteDto,
  ): Promise<RedeemInviteResponseDto> {
    return this.projectInvitesService.redeemInvite(actor, body);
  }

  @Public()
  @Get('invites/:code')
  async resolveInvite(
    @Param('code') code: string,
  ): Promise<LegacyInviteResolveDto> {
    return this.projectInvitesService.resolveInvite(code);
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Post(':projectId/invites')
  @HttpCode(HttpStatus.CREATED)
  async createInvite(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Body() body: CreateProjectInviteDto,
  ): Promise<ProjectInviteResponseDto> {
    return this.projectInvitesService.createInvite(actor, projectId, body);
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Get(':projectId/invites')
  async listInvites(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Query() query: ListProjectInvitesQueryDto,
  ): Promise<readonly ProjectInviteResponseDto[]> {
    return this.projectInvitesService.listInvites(
      actor,
      projectId,
      query.status ?? 'all',
    );
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @Patch(':projectId/invites/:inviteId/revoke')
  async revokeInvite(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('inviteId') inviteId: string,
  ): Promise<ProjectInviteResponseDto> {
    return this.projectInvitesService.revokeInvite(actor, projectId, inviteId);
  }

  @Roles(UserRole.ADMIN, UserRole.SUPERVISOR)
  @UseGuards(QrPlanGuard)
  @SkipTransform()
  @Get(':projectId/invites/:inviteId/qr')
  async getInviteQr(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('projectId') projectId: string,
    @Param('inviteId') inviteId: string,
    @Query() query: GetInviteQrQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const result = await this.projectInvitesService.getInviteQr(
      actor,
      projectId,
      inviteId,
    );

    res.setHeader('Cache-Control', 'private, max-age=300, must-revalidate');

    if (query.format === 'json') {
      res.status(HttpStatus.OK).json({
        success: true,
        data: result.jsonPayload,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    res.setHeader('Content-Type', 'image/png');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="invite-${result.jsonPayload.code}.png"`,
    );
    res.status(HttpStatus.OK).send(result.pngBuffer);
  }
}
