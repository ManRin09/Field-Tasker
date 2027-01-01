import { Injectable } from '@nestjs/common';
import {
  Prisma,
  ProjectMemberStatus,
  UserRole as PrismaUserRole,
} from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import {
  type DomainUserRole,
  UserEntity,
} from '../../domain/entities/user.entity.js';
import { UserEmailAlreadyExistsError } from '../../domain/errors/user-domain.errors.js';
import type {
  CreateUserPersistenceInput,
  ListUsersFilters,
  ListUsersResult,
  UpdateUserPersistenceInput,
  UsersRepositoryPort,
} from '../../domain/ports/users.repository.port.js';

const USER_PUBLIC_SELECT = {
  id: true,
  tenantId: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  projectMemberships: {
    where: { status: ProjectMemberStatus.APPROVED },
    select: {
      isActive: true,
      project: {
        select: { id: true, code: true, name: true },
      },
    },
    orderBy: { assignedAt: 'desc' },
  },
} as const satisfies Prisma.UserSelect;

type PublicUserRecord = Prisma.UserGetPayload<{
  select: typeof USER_PUBLIC_SELECT;
}>;

@Injectable()
export class PrismaUsersRepository implements UsersRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async existsByEmail(email: string): Promise<boolean> {
    const existing = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true },
    });

    return existing !== null;
  }

  async create(input: CreateUserPersistenceInput): Promise<UserEntity> {
    try {
      const created = await this.prisma.user.create({
        data: {
          tenantId: input.tenantId,
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          passwordHash: input.passwordHash,
          role: input.role as PrismaUserRole,
          isActive: input.isActive,
        },
        select: USER_PUBLIC_SELECT,
      });

      return this.toDomain(created);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new UserEmailAlreadyExistsError(input.email);
      }
      throw error;
    }
  }

  async findManyByTenant(filters: ListUsersFilters): Promise<ListUsersResult> {
    const normalizedProjectId = filters.projectId?.trim() || undefined;
    const where: Prisma.UserWhereInput = {
      tenantId: filters.tenantId,
      ...(filters.role !== undefined
        ? { role: filters.role as PrismaUserRole }
        : {}),
      ...(filters.isActive !== undefined ? { isActive: filters.isActive } : {}),
      ...(normalizedProjectId !== undefined
        ? {
            projectMemberships: {
              some: {
                status: ProjectMemberStatus.APPROVED,
                project: {
                  tenantId: filters.tenantId,
                  OR: [
                    { id: normalizedProjectId },
                    { code: normalizedProjectId },
                  ],
                },
              },
            },
          }
        : {}),
    };

    const skip = (filters.page - 1) * filters.limit;

    const projectsPromise =
      typeof this.prisma.project?.findMany === 'function'
        ? this.prisma.project.findMany({
            where: { tenantId: filters.tenantId },
            select: { id: true, code: true, name: true },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]);

    const [records, total, projects] = await Promise.all([
      this.prisma.user.findMany({
        where,
        select: USER_PUBLIC_SELECT,
        orderBy: { createdAt: 'desc' },
        skip,
        take: filters.limit,
      }),
      this.prisma.user.count({ where }),
      projectsPromise,
    ]);

    return {
      items: records.map((record) => this.toDomain(record)),
      total,
      projects,
    };
  }

  async findByIdInTenant(
    id: string,
    tenantId: string,
  ): Promise<UserEntity | null> {
    const record = await this.prisma.user.findFirst({
      where: { id, tenantId },
      select: USER_PUBLIC_SELECT,
    });

    return record ? this.toDomain(record) : null;
  }

  async updateInTenant(
    id: string,
    tenantId: string,
    data: UpdateUserPersistenceInput,
  ): Promise<UserEntity | null> {
    return this.prisma.$transaction(async (tx) => {
      const updateResult = await tx.user.updateMany({
        where: { id, tenantId },
        data: {
          ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.role !== undefined
            ? { role: data.role as PrismaUserRole }
            : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(data.passwordHash !== undefined
            ? { passwordHash: data.passwordHash }
            : {}),
        },
      });

      if (updateResult.count === 0) {
        return null;
      }

      const updated = await tx.user.findFirst({
        where: { id, tenantId },
        select: USER_PUBLIC_SELECT,
      });

      return updated ? this.toDomain(updated) : null;
    });
  }

  async deactivateInTenant(
    id: string,
    tenantId: string,
  ): Promise<UserEntity | null> {
    return this.prisma.$transaction(async (tx) => {
      const updateResult = await tx.user.updateMany({
        where: { id, tenantId },
        data: { isActive: false },
      });

      if (updateResult.count === 0) {
        return null;
      }

      const updated = await tx.user.findFirst({
        where: { id, tenantId },
        select: USER_PUBLIC_SELECT,
      });

      return updated ? this.toDomain(updated) : null;
    });
  }

  private toDomain(record: PublicUserRecord): UserEntity {
    return UserEntity.rehydrate({
      id: record.id,
      tenantId: record.tenantId,
      fullName: record.fullName,
      email: record.email,
      phone: record.phone,
      role: record.role as DomainUserRole,
      isActive: record.isActive,
      assignedProjects: record.projectMemberships.map((membership) => ({
        id: membership.project.id,
        code: membership.project.code,
        name: membership.project.name,
        isActive: membership.isActive ?? true,
      })),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  }
}
