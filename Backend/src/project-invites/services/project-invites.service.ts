import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { EntitlementsService } from '../../billing/entitlements.service.js';
import type { AuthenticatedUser } from '../../core/types/authenticated-user.type.js';
import type {
  CreateProjectInviteDto,
  InviteFilterStatus,
  RedeemProjectInviteDto,
} from '../dto/project-invite-requests.dto.js';
import {
  PROJECT_INVITES_REPOSITORY,
  type ProjectInviteEntity,
  type ProjectInvitesRepositoryPort,
  type ProjectSummaryForInvite,
} from '../repositories/project-invites.repository.js';
import {
  buildInviteJoinUrl,
  generateInviteCode,
  hashInviteCode,
  normalizeInviteCode,
} from '../utils/invite-code.util.js';
import { QrCodeService } from './qr-code.service.js';

export type InviteLifecycleStatus =
  | 'ACTIVE'
  | 'REVOKED'
  | 'EXPIRED'
  | 'EXHAUSTED';

export interface ProjectInviteResponseDto {
  readonly id: string;
  readonly companyId: string;
  readonly projectId: string;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly code: string;
  readonly joinUrl: string;
  readonly roleAssigned: 'TECH' | 'SUPERVISOR';
  readonly status: InviteLifecycleStatus;
  readonly expiresAt: string;
  readonly maxUses: number;
  readonly usesCount: number;
  readonly remainingUses: number;
  readonly revokedAt: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly qrDataUrl?: string;
}

export interface RedeemInviteResponseDto {
  readonly redeemed: true;
  readonly inviteId: string;
  readonly companyId: string;
  readonly projectId: string;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly roleAssigned: 'TECH' | 'SUPERVISOR';
  readonly usesCount: number;
  readonly maxUses: number;
}

export interface InviteQrJsonResponseDto {
  readonly inviteId: string;
  readonly projectId: string;
  readonly code: string;
  readonly joinUrl: string;
  readonly mimeType: 'image/png';
  readonly qrDataUrl: string;
  readonly qrBase64: string;
}

@Injectable()
export class ProjectInvitesService {
  constructor(
    @Inject(PROJECT_INVITES_REPOSITORY)
    private readonly repository: ProjectInvitesRepositoryPort,
    private readonly entitlementsService: EntitlementsService,
    private readonly qrCodeService: QrCodeService,
  ) {}

  async createInvite(
    actor: AuthenticatedUser,
    projectId: string,
    dto: CreateProjectInviteDto,
  ): Promise<ProjectInviteResponseDto> {
    this.assertManagerRole(actor);
    const project = await this.requireProjectInTenant(
      projectId.trim(),
      actor.tenantId,
    );

    if (dto.includeQr) {
      await this.entitlementsService.assertCanGenerateQr(actor.tenantId);
    }

    const expiresAt = this.resolveExpirationDate(dto);
    const maxUses = dto.maxUses ?? 10;
    const roleAssigned = dto.roleAssigned ?? 'TECH';
    const prefix = dto.prefix ?? project.code.slice(0, 6);

    const created = await this.persistWithUniqueCode({
      tenantId: actor.tenantId,
      projectId: project.id,
      prefix,
      roleAssigned,
      expiresAt,
      maxUses,
      createdById: actor.userId,
    });

    const response = this.toDto(created, new Date());
    if (dto.includeQr) {
      const qrDataUrl = await this.qrCodeService.generatePngDataUrl(
        response.joinUrl,
      );
      return { ...response, qrDataUrl };
    }

    return response;
  }

  async listInvites(
    actor: AuthenticatedUser,
    projectId: string,
    statusFilter: InviteFilterStatus = 'all',
  ): Promise<readonly ProjectInviteResponseDto[]> {
    this.assertManagerRole(actor);
    const project = await this.requireProjectInTenant(
      projectId.trim(),
      actor.tenantId,
    );

    const rows = await this.repository.listByProject(
      project.id,
      actor.tenantId,
    );
    const now = new Date();
    const mapped = rows.map((row) => this.toDto(row, now));

    if (statusFilter === 'all') {
      return mapped;
    }

    return mapped.filter((item) => {
      switch (statusFilter) {
        case 'active':
          return item.status === 'ACTIVE';
        case 'revoked':
          return item.status === 'REVOKED';
        case 'expired':
          return item.status === 'EXPIRED' || item.status === 'EXHAUSTED';
      }
    });
  }

  async revokeInvite(
    actor: AuthenticatedUser,
    projectId: string,
    inviteId: string,
  ): Promise<ProjectInviteResponseDto> {
    this.assertManagerRole(actor);
    const project = await this.requireProjectInTenant(
      projectId.trim(),
      actor.tenantId,
    );

    const existing = await this.repository.findByIdInProject(
      inviteId.trim(),
      project.id,
      actor.tenantId,
    );
    if (!existing) {
      throw new NotFoundException({
        code: 'INVITE_NOT_FOUND',
        message: 'La invitación solicitada no existe en este proyecto.',
      });
    }

    const revoked = await this.repository.revokeInvite(
      existing.id,
      actor.tenantId,
      new Date(),
    );
    if (!revoked) {
      throw new NotFoundException({
        code: 'INVITE_NOT_FOUND',
        message: 'No se pudo revocar la invitación.',
      });
    }

    return this.toDto(revoked, new Date());
  }

  async getInviteQr(
    actor: AuthenticatedUser,
    projectId: string,
    inviteId: string,
  ): Promise<{
    readonly pngBuffer: Buffer;
    readonly jsonPayload: InviteQrJsonResponseDto;
  }> {
    this.assertManagerRole(actor);
    await this.entitlementsService.assertCanGenerateQr(actor.tenantId);

    const project = await this.requireProjectInTenant(
      projectId.trim(),
      actor.tenantId,
    );
    const invite = await this.repository.findByIdInProject(
      inviteId.trim(),
      project.id,
      actor.tenantId,
    );
    if (!invite) {
      throw new NotFoundException({
        code: 'INVITE_NOT_FOUND',
        message: 'La invitación solicitada no existe en este proyecto.',
      });
    }

    this.assertInviteIsUsable(invite, new Date());

    const joinUrl = buildInviteJoinUrl(invite.code);
    const pngBuffer = await this.qrCodeService.generatePngBuffer(joinUrl);
    const dataUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;

    return {
      pngBuffer,
      jsonPayload: {
        inviteId: invite.id,
        projectId: invite.projectId,
        code: invite.code,
        joinUrl,
        mimeType: 'image/png',
        qrDataUrl: dataUrl,
        qrBase64: dataUrl,
      },
    };
  }

  async redeemInvite(
    actor: AuthenticatedUser,
    dto: RedeemProjectInviteDto,
  ): Promise<RedeemInviteResponseDto> {
    const normalizedCode = normalizeInviteCode(dto.code);
    if (!normalizedCode) {
      throw new BadRequestException({
        code: 'INVITE_CODE_INVALID',
        message: 'Debes proporcionar un código de invitación válido.',
      });
    }

    const codeHash = hashInviteCode(normalizedCode);
    const invite = await this.repository.findByCodeHash(codeHash);
    if (!invite) {
      throw new NotFoundException({
        code: 'INVITE_NOT_FOUND',
        message: 'El código de invitación no existe.',
      });
    }

    if (invite.tenantId !== actor.tenantId) {
      throw new ForbiddenException({
        code: 'INVITE_TENANT_MISMATCH',
        message:
          'No puedes canjear una invitación que pertenece a otra empresa.',
      });
    }

    const now = new Date();
    this.assertInviteIsUsable(invite, now);

    const redeemed = await this.repository.redeemInviteAtomically({
      inviteId: invite.id,
      tenantId: actor.tenantId,
      projectId: invite.projectId,
      userId: actor.userId,
      maxUses: invite.maxUses,
      now,
    });

    if (!redeemed) {
      throw new BadRequestException({
        code: 'INVITE_EXHAUSTED',
        message: 'El código de invitación ya alcanzó su límite de usos o venció.',
      });
    }

    return {
      redeemed: true,
      inviteId: invite.id,
      companyId: invite.tenantId,
      projectId: invite.projectId,
      projectCode: invite.project?.code ?? null,
      projectName: invite.project?.name ?? null,
      roleAssigned: invite.roleAssigned as 'TECH' | 'SUPERVISOR',
      usesCount: invite.usesCount + 1,
      maxUses: invite.maxUses,
    };
  }

  private assertManagerRole(actor: AuthenticatedUser): void {
    if (actor.role !== 'ADMIN' && actor.role !== 'SUPERVISOR') {
      throw new ForbiddenException({
        code: 'INVITE_FORBIDDEN',
        message:
          'Solo administradores o supervisores pueden gestionar invitaciones de proyecto.',
      });
    }
  }

  private async requireProjectInTenant(
    projectId: string,
    tenantId: string,
  ): Promise<ProjectSummaryForInvite> {
    const project = await this.repository.findProjectInTenant(
      projectId,
      tenantId,
    );
    if (project) {
      return project;
    }

    const existsOutside = await this.repository.projectExistsOutsideTenant(
      projectId,
      tenantId,
    );
    if (existsOutside) {
      throw new ForbiddenException({
        code: 'PROJECT_TENANT_MISMATCH',
        message:
          'No tienes permisos para gestionar invitaciones de un proyecto de otra empresa.',
      });
    }

    throw new NotFoundException({
      code: 'PROJECT_NOT_FOUND',
      message: `El proyecto "${projectId}" no fue encontrado.`,
    });
  }

  private resolveExpirationDate(dto: CreateProjectInviteDto): Date {
    const nowMs = Date.now();
    if (dto.expiresAt) {
      const parsed = new Date(dto.expiresAt);
      if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= nowMs) {
        throw new BadRequestException({
          code: 'INVITE_EXPIRATION_INVALID',
          message: 'La fecha de expiración debe estar en el futuro.',
        });
      }
      return parsed;
    }

    const hours = dto.expiresInHours ?? 72;
    return new Date(nowMs + hours * 60 * 60 * 1000);
  }

  private assertInviteIsUsable(invite: ProjectInviteEntity, now: Date): void {
    if (invite.revokedAt !== null) {
      throw new BadRequestException({
        code: 'INVITE_REVOKED',
        message: 'El código de invitación fue revocado.',
      });
    }
    if (invite.expiresAt.getTime() <= now.getTime()) {
      throw new BadRequestException({
        code: 'INVITE_EXPIRED',
        message: 'El código de invitación ha expirado.',
      });
    }
    if (invite.usesCount >= invite.maxUses) {
      throw new BadRequestException({
        code: 'INVITE_EXHAUSTED',
        message: 'El código de invitación alcanzó el máximo de usos permitidos.',
      });
    }
  }

  private async persistWithUniqueCode(params: {
    tenantId: string;
    projectId: string;
    prefix: string;
    roleAssigned: 'TECH' | 'SUPERVISOR';
    expiresAt: Date;
    maxUses: number;
    createdById: string;
  }): Promise<ProjectInviteEntity> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const code = generateInviteCode(params.prefix);
      const codeHash = hashInviteCode(code);
      try {
        return await this.repository.createInvite({
          tenantId: params.tenantId,
          projectId: params.projectId,
          code,
          codeHash,
          roleAssigned: params.roleAssigned,
          expiresAt: params.expiresAt,
          maxUses: params.maxUses,
          createdById: params.createdById,
        });
      } catch (error) {
        const isUniqueCollision =
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002';
        if (!isUniqueCollision || attempt === 2) {
          throw error;
        }
      }
    }

    throw new BadRequestException(
      'No fue posible generar un código de invitación único.',
    );
  }

  private resolveLifecycleStatus(
    invite: ProjectInviteEntity,
    now: Date,
  ): InviteLifecycleStatus {
    if (invite.revokedAt !== null) {
      return 'REVOKED';
    }
    if (invite.expiresAt.getTime() <= now.getTime()) {
      return 'EXPIRED';
    }
    if (invite.usesCount >= invite.maxUses) {
      return 'EXHAUSTED';
    }
    return 'ACTIVE';
  }

  private toDto(
    invite: ProjectInviteEntity,
    now: Date,
  ): ProjectInviteResponseDto {
    return {
      id: invite.id,
      companyId: invite.tenantId,
      projectId: invite.projectId,
      projectCode: invite.project?.code ?? null,
      projectName: invite.project?.name ?? null,
      code: invite.code,
      joinUrl: buildInviteJoinUrl(invite.code),
      roleAssigned: invite.roleAssigned as 'TECH' | 'SUPERVISOR',
      status: this.resolveLifecycleStatus(invite, now),
      expiresAt: invite.expiresAt.toISOString(),
      maxUses: invite.maxUses,
      usesCount: invite.usesCount,
      remainingUses: Math.max(0, invite.maxUses - invite.usesCount),
      revokedAt: invite.revokedAt ? invite.revokedAt.toISOString() : null,
      createdBy: invite.createdById,
      createdAt: invite.createdAt.toISOString(),
    };
  }
}
