import { type ArgumentsHost, type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ProjectMemberStatus,
  SubscriptionStatus,
  UserRole,
} from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from '../../core/filters/http-exception.filter.js';
import type { ProjectsRepositoryPort } from '../../projects/domain/ports/projects.repository.port.js';
import type { PrismaService } from '../../shared/prisma/prisma.service.js';
import { EntitlementsService } from '../application/services/entitlements.service.js';
import { FeatureFlagGuard } from '../infrastructure/guards/feature-flag.guard.js';
import { PLAN_LIMITS } from '../domain/constants/plan-limits.js';

function createPrismaMock(options: {
  planCode?: 'LITE' | 'PRO' | 'PRO_PLUS';
  status?: SubscriptionStatus;
  membersByProject?: Record<
    string,
    {
      supervisors?: number;
      technicians?: number;
      pending?: number;
      rejected?: number;
    }
  >;
}) {
  const {
    planCode = 'LITE',
    status = SubscriptionStatus.ACTIVE,
    membersByProject = {},
  } = options;

  return {
    subscription: {
      findUnique: vi.fn().mockResolvedValue({ planCode, status }),
    },
    projectMember: {
      count: vi.fn(
        async (args: {
          where?: {
            status?: ProjectMemberStatus;
            isActive?: boolean;
            project?: { OR?: Array<{ id?: string; code?: string }> };
            user?: { role?: UserRole };
          };
        }) => {
          if (
            args.where?.status !== ProjectMemberStatus.APPROVED ||
            args.where?.isActive !== true
          ) {
            return 0;
          }
          const projectId = args.where.project?.OR?.[0]?.id ?? '';
          const entry = membersByProject[projectId];
          if (!entry) return 0;
          return args.where.user?.role === UserRole.SUPERVISOR
            ? (entry.supervisors ?? 0)
            : (entry.technicians ?? 0);
        },
      ),
    },
  } as unknown as PrismaService;
}

function createProjectsRepoMock(
  projects: number,
  evidencesThisMonth: number,
): ProjectsRepositoryPort {
  return {
    listByTenant: vi.fn(),
    findByIdInTenant: vi.fn(),
    existsOutsideTenant: vi.fn(),
    createInTenant: vi.fn(),
    updateInTenant: vi.fn(),
    deleteInTenant: vi.fn(),
    createTaskInTenant: vi.fn(),
    updateTaskStatusInTenant: vi.fn(),
    addEvidenceInTenant: vi.fn(),
    rotateQrInviteCodeInTenant: vi.fn(),
    getTenantUsageStats: vi
      .fn()
      .mockResolvedValue({ projects, evidencesThisMonth }),
  };
}

describe('PLAN_LIMITS matrix', () => {
  it('defines typed limits, feature flags, and benefits for LITE, PRO, and PRO_PLUS', () => {
    expect(PLAN_LIMITS.LITE.limits).toEqual({
      maxProjects: 5,
      maxSupervisors: 1,
      maxTechnicians: 5,
      maxEvidencesPerMonth: 200,
    });
    expect(PLAN_LIMITS.LITE.benefits.length).toBeGreaterThan(0);
    expect(PLAN_LIMITS.PRO.features.canConnectGoogleDrive).toBe(true);
    expect(PLAN_LIMITS.PRO.features.customBranding).toBe(false);
    expect(PLAN_LIMITS.PRO_PLUS.limits).toEqual({
      maxProjects: null,
      maxSupervisors: null,
      maxTechnicians: null,
      maxEvidencesPerMonth: null,
    });
    expect(PLAN_LIMITS.PRO_PLUS.features.customBranding).toBe(true);
  });
});

describe('EntitlementsService', () => {
  it('returns plan, status, limits, real per-project usage, and features for a tenant', async () => {
    const service = new EntitlementsService(
      createPrismaMock({
        planCode: 'PRO',
        membersByProject: {
          'prj-a': { supervisors: 2, technicians: 7, pending: 4, rejected: 2 },
          'prj-b': { supervisors: 1, technicians: 3 },
        },
      }),
      createProjectsRepoMock(4, 120),
    );

    const projectResult = await service.getTenantEntitlements(
      'tenant-pro',
      'prj-a',
    );

    expect(projectResult).toEqual({
      plan: 'PRO',
      planName: 'Pro',
      status: 'ACTIVE',
      projectId: 'prj-a',
      limits: PLAN_LIMITS.PRO.limits,
      usage: {
        projects: 4,
        supervisors: 2,
        technicians: 7,
        evidencesThisMonth: 120,
      },
      features: PLAN_LIMITS.PRO.features,
    });

    const tenantResult = await service.getTenantEntitlements('tenant-pro');
    expect(tenantResult.projectId).toBeNull();
    expect(tenantResult.usage).toEqual({
      projects: 4,
      supervisors: 0,
      technicians: 0,
      evidencesThisMonth: 120,
    });
  });

  it('throws 403 PLAN_LIMIT_REACHED when maxProjects is reached on LITE, and allows unlimited on PRO_PLUS', async () => {
    const liteService = new EntitlementsService(
      createPrismaMock({ planCode: 'LITE' }),
      createProjectsRepoMock(5, 10),
    );

    await expect(
      liteService.assertCanCreateProject('tenant-lite'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxProjects',
      }),
    });

    const proPlusService = new EntitlementsService(
      createPrismaMock({ planCode: 'PRO_PLUS' }),
      createProjectsRepoMock(500, 10000),
    );

    await expect(
      proPlusService.assertCanCreateProject('tenant-plus'),
    ).resolves.toBeUndefined();
  });

  it('enforces maxSupervisors and maxTechnicians strictly per project (APPROVED only), so Project A full does not block Project B', async () => {
    const service = new EntitlementsService(
      createPrismaMock({
        planCode: 'LITE',
        membersByProject: {
          'prj-a': { supervisors: 1, technicians: 5, pending: 3, rejected: 1 },
          'prj-b': { supervisors: 0, technicians: 0 },
        },
      }),
      createProjectsRepoMock(2, 0),
    );

    // Project A is at limit -> blocked
    await expect(
      service.assertCanAddMember('tenant-basic', 'SUPERVISOR', 'prj-a'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxSupervisors',
      }),
    });

    await expect(
      service.assertCanAddMember('tenant-basic', 'TECHNICIAN', 'prj-a'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxTechnicians',
      }),
    });

    // Project B has independent quota -> allowed
    await expect(
      service.assertCanAddMember('tenant-basic', 'SUPERVISOR', 'prj-b'),
    ).resolves.toBeUndefined();

    await expect(
      service.assertCanAddMember('tenant-basic', 'TECHNICIAN', 'prj-b'),
    ).resolves.toBeUndefined();

    // Standalone check without projectId only verifies active subscription
    await expect(
      service.assertCanAddMember('tenant-basic', 'SUPERVISOR'),
    ).resolves.toBeUndefined();
  });

  it('enforces maxEvidencesPerMonth limit on LITE', async () => {
    const service = new EntitlementsService(
      createPrismaMock({ planCode: 'LITE' }),
      createProjectsRepoMock(1, 200),
    );

    await expect(
      service.assertCanUploadEvidence('tenant-lite'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxEvidencesPerMonth',
      }),
    });
  });

  it('throws 403 FEATURE_NOT_AVAILABLE when plan does not include a feature', async () => {
    const liteService = new EntitlementsService(
      createPrismaMock({ planCode: 'LITE' }),
      createProjectsRepoMock(1, 0),
    );

    await expect(
      liteService.assertFeatureEnabled('tenant-lite', 'canUseQrCheckIn'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'FEATURE_NOT_AVAILABLE',
        feature: 'canUseQrCheckIn',
      }),
    });

    await expect(
      liteService.assertFeatureEnabled(
        'tenant-lite',
        'canConnectGoogleDrive',
      ),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'FEATURE_NOT_AVAILABLE',
        feature: 'canConnectGoogleDrive',
      }),
    });

    await expect(
      liteService.assertFeatureEnabled('tenant-lite', 'customBranding'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'FEATURE_NOT_AVAILABLE',
        feature: 'customBranding',
      }),
    });
  });

  it('enforces FeatureFlagGuard via Reflector metadata', async () => {
    const entitlementsService = new EntitlementsService(
      createPrismaMock({ planCode: 'PRO' }),
      createProjectsRepoMock(1, 0),
    );
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue('customBranding'),
    } as unknown as Reflector;
    const guard = new FeatureFlagGuard(reflector, entitlementsService);

    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { tenantId: 'tenant-pro' } }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'FEATURE_NOT_AVAILABLE',
        feature: 'customBranding',
      }),
    });
  });

  it('preserves structured code, limit, and feature fields in HttpExceptionFilter responses', () => {
    const filter = new HttpExceptionFilter();
    const jsonMock = vi.fn();
    const statusMock = vi.fn().mockReturnValue({ json: jsonMock });

    const host = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          url: '/projects',
          originalUrl: '/projects',
          requestId: 'req-ent-1',
          header: () => undefined,
        }),
        getResponse: () => ({ status: statusMock }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(
      new ForbiddenException({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxProjects',
        message: 'Límite de proyectos alcanzado.',
      }),
      host,
    );

    expect(statusMock).toHaveBeenCalledWith(403);
    expect(jsonMock).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 403,
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxProjects',
        message: 'Límite de proyectos alcanzado.',
      }),
    );
  });
});
