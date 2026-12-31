import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ProjectMemberStatus } from '@prisma/client';
import { EntitlementsService } from '../../billing/application/services/entitlements.service.js';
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

export interface InvitePreviewResponseDto {
  readonly valid: true;
  readonly code: string;
  readonly plate: string;
  readonly companyName: string;
  readonly projectName: string;
  readonly roleAssigned: 'TECH' | 'SUPERVISOR';
  readonly requiresPayment: false;
}

export interface LegacyInviteResolveDto {
  readonly projectId: string;
  readonly projectCode: string;
  readonly projectName: string;
  readonly companyName: string;
  readonly qrInviteCode: string;
  readonly invitePlateCode: string;
  readonly allowedRoles: readonly ('TECH' | 'SUPERVISOR')[];
  readonly requiresPayment: false;
}

export interface RedeemInviteResponseDto {
  readonly redeemed: true;
  readonly inviteId: string;
  readonly companyId: string;
  readonly companyName: string | null;
  readonly projectId: string;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly plate: string | null;
  readonly roleAssigned: 'TECH' | 'SUPERVISOR';
  readonly membershipStatus: ProjectMemberStatus;
  readonly usesCount: number;
  readonly maxUses: number;
}

export interface InviteStatusResponseDto {
  readonly hasRequest: boolean;
  readonly status: ProjectMemberStatus | null;
  readonly projectId: string | null;
  readonly projectCode: string | null;
  readonly projectName: string | null;
  readonly companyName: string | null;
  readonly plate: string | null;
  readonly role: 'ADMIN' | 'SUPERVISOR' | 'TECH';
  readonly requestedAt: string | null;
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

  async previewInvite(rawCode: string): Promise<InvitePreviewResponseDto> {
    const normalizedCode = normalizeInviteCode(rawCode);
    if (!normalizedCode) {
      throw new BadRequestException({
        code: 'INVITE_CODE_INVALID',
        message: 'Debes proporcionar un código QR, placa o enlace válido.',
      });
    }

    const invite = await this.repository.findByCodeHash(
      hashInviteCode(normalizedCode),
    );
    if (invite) {
      this.assertInviteIsUsable(invite, new Date());
      const subStatus = invite.project?.tenant?.subscription?.status;
      if (subStatus && subStatus !== 'ACTIVE') {
        throw new ForbiddenException({
          code: 'INVITE_TENANT_INACTIVE',
          message: 'La empresa emisora de esta invitación no se encuentra activa.',
        });
      }
      return {
        valid: true,
        code: normalizeInviteCode(invite.code),
        plate: invite.project?.invitePlateCode ?? '',
        companyName: invite.project?.tenant?.name ?? 'Empresa FieldTasker',
        projectName: invite.project?.name ?? 'Proyecto FieldTasker',
        roleAssigned:
          invite.roleAssigned === 'SUPERVISOR' ? 'SUPERVISOR' : 'TECH',
        requiresPayment: false,
      };
    }

    const project =
      await this.repository.findProjectByPublicInviteCode(normalizedCode);
    if (!project) {
      throw new NotFoundException({
        code: 'INVITE_NOT_FOUND',
        message: 'El código de invitación o placa ingresada no existe.',
      });
    }

    if (!project.tenantActive) {
      throw new ForbiddenException({
        code: 'INVITE_TENANT_INACTIVE',
        message: 'La empresa emisora de esta invitación no se encuentra activa.',
      });
    }

    return {
      valid: true,
      code: normalizeInviteCode(project.qrInviteCode),
      plate: project.invitePlateCode,
      companyName: project.companyName,
      projectName: project.name,
      roleAssigned: 'TECH',
      requiresPayment: false,
    };
  }

  async resolveInvite(rawCode: string): Promise<LegacyInviteResolveDto> {
    const normalizedCode = normalizeInviteCode(rawCode);
    if (!normalizedCode) {
      throw new NotFoundException({
        code: 'INVITE_NOT_FOUND',
        message: `El código de invitación o placa "${rawCode}" no es válido o ha expirado.`,
      });
    }

    const invite = await this.repository.findByCodeHash(
      hashInviteCode(normalizedCode),
    );
    if (invite) {
      this.assertInviteIsUsable(invite, new Date());
      const subStatus = invite.project?.tenant?.subscription?.status;
      if (subStatus && subStatus !== 'ACTIVE') {
        throw new ForbiddenException({
          code: 'INVITE_TENANT_INACTIVE',
          message: 'La empresa emisora de esta invitación no se encuentra activa.',
        });
      }
      return {
        projectId: invite.projectId,
        projectCode: invite.project?.code ?? '',
        projectName: invite.project?.name ?? 'Proyecto FieldTasker',
        companyName: invite.project?.tenant?.name ?? 'Empresa FieldTasker',
        qrInviteCode: normalizeInviteCode(invite.code),
        invitePlateCode: invite.project?.invitePlateCode ?? '',
        allowedRoles: ['TECH', 'SUPERVISOR'],
        requiresPayment: false,
      };
    }

    const project =
      await this.repository.findProjectByPublicInviteCode(normalizedCode);
    if (!project) {
      throw new NotFoundException({
        code: 'INVITE_NOT_FOUND',
        message: `El código de invitación o placa "${normalizedCode}" no es válido o ha expirado.`,
      });
    }

    if (!project.tenantActive) {
      throw new ForbiddenException({
        code: 'INVITE_TENANT_INACTIVE',
        message: 'La empresa emisora de esta invitación no se encuentra activa.',
      });
    }

    return {
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
      companyName: project.companyName,
      qrInviteCode: normalizeInviteCode(project.qrInviteCode),
      invitePlateCode: project.invitePlateCode,
      allowedRoles: ['TECH', 'SUPERVISOR'],
      requiresPayment: false,
    };
  }

  async getInviteStatus(
    actor: AuthenticatedUser,
    query: { code?: string; projectId?: string },
  ): Promise<InviteStatusResponseDto> {
    let targetProjectId = query.projectId?.trim() || undefined;

    if (!targetProjectId && query.code?.trim()) {
      const normalizedCode = normalizeInviteCode(query.code);
      if (normalizedCode) {
        const invite = await this.repository.findByCodeHash(
          hashInviteCode(normalizedCode),
        );
        if (invite) {
          if (invite.tenantId !== actor.tenantId) {
            throw new ForbiddenException({
              code: 'INVITE_TENANT_MISMATCH',
              message:
                'No tienes permisos para consultar una invitación de otra empresa.',
            });
          }
          targetProjectId = invite.projectId;
        } else {
          const project =
            await this.repository.findProjectByPublicInviteCode(normalizedCode);
          if (project) {
            if (project.tenantId !== actor.tenantId) {
              throw new ForbiddenException({
                code: 'INVITE_TENANT_MISMATCH',
                message:
                  'No tienes permisos para consultar un proyecto de otra empresa.',
              });
            }
            targetProjectId = project.id;
          }
        }
      }
    }

    const statusRecord = await this.repository.findMembershipStatus({
      tenantId: actor.tenantId,
      userId: actor.userId,
      projectId: targetProjectId,
    });

    if (!statusRecord) {
      return {
        hasRequest: false,
        status: null,
        projectId: null,
        projectCode: null,
        projectName: null,
        companyName: null,
        plate: null,
        role: actor.role,
        requestedAt: null,
      };
    }

    return {
      hasRequest: true,
      status: statusRecord.status,
      projectId: statusRecord.projectId,
      projectCode: statusRecord.projectCode,
      projectName: statusRecord.projectName,
      companyName: statusRecord.companyName,
      plate: statusRecord.plate,
      role: actor.role,
      requestedAt: statusRecord.assignedAt.toISOString(),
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
    if (invite) {
      if (invite.tenantId !== actor.tenantId) {
        throw new ForbiddenException({
          code: 'INVITE_TENANT_MISMATCH',
          message:
            'No puedes canjear una invitación que pertenece a otra empresa.',
        });
      }

      const now = new Date();
      this.assertInviteIsUsable(invite, now);

      const atomicResult = await this.repository.redeemInviteAtomically({
        inviteId: invite.id,
        tenantId: actor.tenantId,
        projectId: invite.projectId,
        userId: actor.userId,
        maxUses: invite.maxUses,
        now,
      });

      if (!atomicResult.redeemed) {
        throw new BadRequestException({
          code: 'INVITE_EXHAUSTED',
          message:
            'El código de invitación ya alcanzó su límite de usos o venció.',
        });
      }

      return {
        redeemed: true,
        inviteId: invite.id,
        companyId: invite.tenantId,
        companyName: invite.project?.tenant?.name ?? null,
        projectId: invite.projectId,
        projectCode: invite.project?.code ?? null,
        projectName: invite.project?.name ?? null,
        plate: invite.project?.invitePlateCode ?? null,
        roleAssigned:
          invite.roleAssigned === 'SUPERVISOR' ? 'SUPERVISOR' : 'TECH',
        membershipStatus: atomicResult.membershipStatus,
        usesCount: invite.usesCount + 1,
        maxUses: invite.maxUses,
      };
    }

    const project =
      await this.repository.findProjectByPublicInviteCode(normalizedCode);
    if (!project) {
      throw new NotFoundException({
        code: 'INVITE_NOT_FOUND',
        message: 'El código de invitación no existe.',
      });
    }

    if (project.tenantId !== actor.tenantId) {
      throw new ForbiddenException({
        code: 'INVITE_TENANT_MISMATCH',
        message:
          'No puedes canjear una invitación que pertenece a otra empresa.',
      });
    }

    if (!project.tenantActive) {
      throw new ForbiddenException({
        code: 'INVITE_TENANT_INACTIVE',
        message: 'La empresa emisora de esta invitación no se encuentra activa.',
      });
    }

    const membershipStatus = await this.repository.upsertProjectMemberPending({
      projectId: project.id,
      userId: actor.userId,
    });

    return {
      redeemed: true,
      inviteId: project.id,
      companyId: project.tenantId,
      companyName: project.companyName,
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
      plate: project.invitePlateCode,
      roleAssigned: actor.role === 'SUPERVISOR' ? 'SUPERVISOR' : 'TECH',
      membershipStatus,
      usesCount: 1,
      maxUses: 1,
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
