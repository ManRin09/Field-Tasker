import { Injectable } from '@nestjs/common';
import type { UserRole } from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service.js';

export const PROJECT_INVITES_REPOSITORY = Symbol('PROJECT_INVITES_REPOSITORY');

export interface ProjectSummaryForInvite {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
}

export interface ProjectInviteEntity {
  readonly id: string;
  readonly tenantId: string;
  readonly projectId: string;
  readonly code: string;
  readonly codeHash: string;
  readonly roleAssigned: UserRole;
  readonly expiresAt: Date;
  readonly maxUses: number;
  readonly usesCount: number;
  readonly revokedAt: Date | null;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly project?: {
    readonly code: string;
    readonly name: string;
  };
}

export interface CreateProjectInvitePersistenceInput {
  readonly tenantId: string;
  readonly projectId: string;
  readonly code: string;
  readonly codeHash: string;
  readonly roleAssigned: 'TECH' | 'SUPERVISOR';
  readonly expiresAt: Date;
  readonly maxUses: number;
  readonly createdById: string;
}

export interface RedeemInviteAtomicInput {
  readonly inviteId: string;
  readonly tenantId: string;
  readonly projectId: string;
  readonly userId: string;
  readonly maxUses: number;
  readonly now: Date;
}

export interface ProjectInvitesRepositoryPort {
  findProjectInTenant(
    projectId: string,
    tenantId: string,
  ): Promise<ProjectSummaryForInvite | null>;
  projectExistsOutsideTenant(
    projectId: string,
    tenantId: string,
  ): Promise<boolean>;
  createInvite(
    input: CreateProjectInvitePersistenceInput,
  ): Promise<ProjectInviteEntity>;
  listByProject(
    projectId: string,
    tenantId: string,
  ): Promise<readonly ProjectInviteEntity[]>;
  findByIdInProject(
    inviteId: string,
    projectId: string,
    tenantId: string,
  ): Promise<ProjectInviteEntity | null>;
  revokeInvite(
    inviteId: string,
    tenantId: string,
    revokedAt: Date,
  ): Promise<ProjectInviteEntity | null>;
  findByCodeHash(codeHash: string): Promise<ProjectInviteEntity | null>;
  redeemInviteAtomically(input: RedeemInviteAtomicInput): Promise<boolean>;
}

@Injectable()
export class PrismaProjectInvitesRepository
  implements ProjectInvitesRepositoryPort
{
  constructor(private readonly prisma: PrismaService) {}

  async findProjectInTenant(
    projectId: string,
    tenantId: string,
  ): Promise<ProjectSummaryForInvite | null> {
    return this.prisma.project.findFirst({
      where: {
        tenantId,
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: {
        id: true,
        tenantId: true,
        code: true,
        name: true,
      },
    });
  }

  async projectExistsOutsideTenant(
    projectId: string,
    tenantId: string,
  ): Promise<boolean> {
    const found = await this.prisma.project.findFirst({
      where: {
        tenantId: { not: tenantId },
        OR: [{ id: projectId }, { code: projectId }],
      },
      select: { id: true },
    });
    return found !== null;
  }

  async createInvite(
    input: CreateProjectInvitePersistenceInput,
  ): Promise<ProjectInviteEntity> {
    return this.prisma.projectInvite.create({
      data: {
        tenantId: input.tenantId,
        projectId: input.projectId,
        code: input.code,
        codeHash: input.codeHash,
        roleAssigned: input.roleAssigned,
        expiresAt: input.expiresAt,
        maxUses: input.maxUses,
        createdById: input.createdById,
      },
      include: {
        project: {
          select: { code: true, name: true },
        },
      },
    });
  }

  async listByProject(
    projectId: string,
    tenantId: string,
  ): Promise<readonly ProjectInviteEntity[]> {
    return this.prisma.projectInvite.findMany({
      where: {
        projectId,
        tenantId,
      },
      include: {
        project: {
          select: { code: true, name: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async findByIdInProject(
    inviteId: string,
    projectId: string,
    tenantId: string,
  ): Promise<ProjectInviteEntity | null> {
    return this.prisma.projectInvite.findFirst({
      where: {
        id: inviteId,
        projectId,
        tenantId,
      },
      include: {
        project: {
          select: { code: true, name: true },
        },
      },
    });
  }

  async revokeInvite(
    inviteId: string,
    tenantId: string,
    revokedAt: Date,
  ): Promise<ProjectInviteEntity | null> {
    const updated = await this.prisma.projectInvite.updateMany({
      where: {
        id: inviteId,
        tenantId,
        revokedAt: null,
      },
      data: { revokedAt },
    });

    if (updated.count === 0) {
      return this.prisma.projectInvite.findFirst({
        where: { id: inviteId, tenantId },
        include: {
          project: {
            select: { code: true, name: true },
          },
        },
      });
    }

    return this.prisma.projectInvite.findFirst({
      where: { id: inviteId, tenantId },
      include: {
        project: {
          select: { code: true, name: true },
        },
      },
    });
  }

  async findByCodeHash(codeHash: string): Promise<ProjectInviteEntity | null> {
    return this.prisma.projectInvite.findUnique({
      where: { codeHash },
      include: {
        project: {
          select: { code: true, name: true },
        },
      },
    });
  }

  async redeemInviteAtomically(
    input: RedeemInviteAtomicInput,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.projectInvite.updateMany({
        where: {
          id: input.inviteId,
          tenantId: input.tenantId,
          revokedAt: null,
          expiresAt: { gt: input.now },
          usesCount: { lt: input.maxUses },
        },
        data: {
          usesCount: { increment: 1 },
        },
      });

      if (updated.count !== 1) {
        return false;
      }

      await tx.projectMember.upsert({
        where: {
          projectId_userId: {
            projectId: input.projectId,
            userId: input.userId,
          },
        },
        create: {
          projectId: input.projectId,
          userId: input.userId,
        },
        update: {},
      });

      return true;
    });
  }
}
