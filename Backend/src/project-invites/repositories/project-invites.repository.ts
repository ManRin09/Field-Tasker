import { Injectable } from '@nestjs/common';
import {
  ProjectMemberStatus,
  SubscriptionStatus,
  type UserRole,
} from '@prisma/client';
import { PrismaService } from '../../shared/prisma/prisma.service.js';

export const PROJECT_INVITES_REPOSITORY = Symbol('PROJECT_INVITES_REPOSITORY');

export interface ProjectSummaryForInvite {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
}

export interface ProjectPublicInviteMatch {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly qrInviteCode: string;
  readonly invitePlateCode: string;
  readonly companyName: string;
  readonly tenantActive: boolean;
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
    readonly invitePlateCode?: string;
    readonly tenant?: {
      readonly name: string;
      readonly subscription?: {
        readonly status: SubscriptionStatus;
      } | null;
    };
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

export interface RedeemInviteAtomicResult {
  readonly redeemed: boolean;
  readonly membershipStatus: ProjectMemberStatus;
}

export interface MembershipStatusRecord {
  readonly projectId: string;
  readonly projectCode: string;
  readonly projectName: string;
  readonly companyName: string;
  readonly plate: string;
  readonly status: ProjectMemberStatus;
  readonly assignedAt: Date;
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
  findProjectByPublicInviteCode(
    normalizedCode: string,
  ): Promise<ProjectPublicInviteMatch | null>;
  redeemInviteAtomically(
    input: RedeemInviteAtomicInput,
  ): Promise<RedeemInviteAtomicResult>;
  upsertProjectMemberPending(input: {
    projectId: string;
    userId: string;
  }): Promise<ProjectMemberStatus>;
  findMembershipStatus(input: {
    tenantId: string;
    userId: string;
    projectId?: string;
  }): Promise<MembershipStatusRecord | null>;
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
          select: { code: true, name: true, invitePlateCode: true },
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
          select: { code: true, name: true, invitePlateCode: true },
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
          select: { code: true, name: true, invitePlateCode: true },
        },
      },
    });
  }

  async revokeInvite(
    inviteId: string,
    tenantId: string,
    revokedAt: Date,
  ): Promise<ProjectInviteEntity | null> {
    await this.prisma.projectInvite.updateMany({
      where: {
        id: inviteId,
        tenantId,
        revokedAt: null,
      },
      data: { revokedAt },
    });

    return this.prisma.projectInvite.findFirst({
      where: { id: inviteId, tenantId },
      include: {
        project: {
          select: { code: true, name: true, invitePlateCode: true },
        },
      },
    });
  }

  async findByCodeHash(codeHash: string): Promise<ProjectInviteEntity | null> {
    return this.prisma.projectInvite.findUnique({
      where: { codeHash },
      include: {
        project: {
          select: {
            code: true,
            name: true,
            invitePlateCode: true,
            tenant: {
              select: {
                name: true,
                subscription: {
                  select: { status: true },
                },
              },
            },
          },
        },
      },
    });
  }

  async findProjectByPublicInviteCode(
    normalizedCode: string,
  ): Promise<ProjectPublicInviteMatch | null> {
    const digitsOnly = normalizedCode.replace(/\D/g, '');
    const legacyHyphenated =
      normalizedCode.startsWith('FTQR') && normalizedCode.length >= 10
        ? `FT-QR-${normalizedCode.slice(4, 10)}-${normalizedCode.slice(10)}`
        : null;

    const found = await this.prisma.project.findFirst({
      where: {
        OR: [
          { qrInviteCode: { equals: normalizedCode, mode: 'insensitive' } },
          ...(legacyHyphenated
            ? [
                {
                  qrInviteCode: {
                    equals: legacyHyphenated,
                    mode: 'insensitive' as const,
                  },
                },
              ]
            : []),
          ...(digitsOnly.length === 6
            ? [{ invitePlateCode: digitsOnly }]
            : []),
        ],
      },
      include: {
        tenant: {
          select: {
            name: true,
            subscription: {
              select: { status: true },
            },
          },
        },
      },
    });

    if (!found) {
      return null;
    }

    return {
      id: found.id,
      tenantId: found.tenantId,
      code: found.code,
      name: found.name,
      qrInviteCode: found.qrInviteCode,
      invitePlateCode: found.invitePlateCode,
      companyName: found.tenant.name,
      tenantActive:
        found.tenant.subscription?.status === SubscriptionStatus.ACTIVE,
    };
  }

  async redeemInviteAtomically(
    input: RedeemInviteAtomicInput,
  ): Promise<RedeemInviteAtomicResult> {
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
        return {
          redeemed: false,
          membershipStatus: ProjectMemberStatus.PENDING,
        };
      }

      const existing = await tx.projectMember.findUnique({
        where: {
          projectId_userId: {
            projectId: input.projectId,
            userId: input.userId,
          },
        },
        select: { status: true },
      });

      if (!existing) {
        await tx.projectMember.create({
          data: {
            projectId: input.projectId,
            userId: input.userId,
            status: ProjectMemberStatus.PENDING,
          },
        });
        return {
          redeemed: true,
          membershipStatus: ProjectMemberStatus.PENDING,
        };
      }

      if (existing.status === ProjectMemberStatus.REJECTED) {
        await tx.projectMember.update({
          where: {
            projectId_userId: {
              projectId: input.projectId,
              userId: input.userId,
            },
          },
          data: {
            status: ProjectMemberStatus.PENDING,
            assignedAt: input.now,
          },
        });
        return {
          redeemed: true,
          membershipStatus: ProjectMemberStatus.PENDING,
        };
      }

      return {
        redeemed: true,
        membershipStatus: existing.status,
      };
    });
  }

  async upsertProjectMemberPending(input: {
    projectId: string;
    userId: string;
  }): Promise<ProjectMemberStatus> {
    const existing = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: {
          projectId: input.projectId,
          userId: input.userId,
        },
      },
      select: { status: true },
    });

    if (!existing) {
      await this.prisma.projectMember.create({
        data: {
          projectId: input.projectId,
          userId: input.userId,
          status: ProjectMemberStatus.PENDING,
        },
      });
      return ProjectMemberStatus.PENDING;
    }

    if (existing.status === ProjectMemberStatus.REJECTED) {
      await this.prisma.projectMember.update({
        where: {
          projectId_userId: {
            projectId: input.projectId,
            userId: input.userId,
          },
        },
        data: {
          status: ProjectMemberStatus.PENDING,
          assignedAt: new Date(),
        },
      });
      return ProjectMemberStatus.PENDING;
    }

    return existing.status;
  }

  async findMembershipStatus(input: {
    tenantId: string;
    userId: string;
    projectId?: string;
  }): Promise<MembershipStatusRecord | null> {
    const members = await this.prisma.projectMember.findMany({
      where: {
        userId: input.userId,
        project: {
          tenantId: input.tenantId,
          ...(input.projectId ? { id: input.projectId } : {}),
        },
      },
      include: {
        project: {
          select: {
            id: true,
            code: true,
            name: true,
            invitePlateCode: true,
            tenant: {
              select: { name: true },
            },
          },
        },
      },
      orderBy: [{ assignedAt: 'desc' }],
    });

    if (members.length === 0) {
      return null;
    }

    const picked =
      input.projectId
        ? members[0]
        : (members.find((m) => m.status === ProjectMemberStatus.PENDING) ??
          members[0]);

    return {
      projectId: picked.project.id,
      projectCode: picked.project.code,
      projectName: picked.project.name,
      companyName: picked.project.tenant.name,
      plate: picked.project.invitePlateCode,
      status: picked.status,
      assignedAt: picked.assignedAt,
    };
  }
}
