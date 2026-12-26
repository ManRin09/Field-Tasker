import { type ArgumentsHost, type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SubscriptionStatus, UserRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import { HttpExceptionFilter } from '../../core/filters/http-exception.filter.js';
import type { ProjectsRepositoryPort } from '../../projects/domain/ports/projects.repository.port.js';
import type { PrismaService } from '../../shared/prisma/prisma.service.js';
import { EntitlementsService } from '../entitlements.service.js';
import { FeatureFlagGuard } from '../guards/feature-flag.guard.js';
import { PLAN_LIMITS } from '../plan-limits.js';

function createPrismaMock(options: {
  planCode?: 'BASIC' | 'PRO' | 'PRO_PLUS';
  status?: SubscriptionStatus;
  supervisors?: number;
  technicians?: number;
}) {
  const {
    planCode = 'BASIC',
    status = SubscriptionStatus.ACTIVE,
    supervisors = 0,
    technicians = 0,
  } = options;

  return {
    subscription: {
      findUnique: vi.fn().mockResolvedValue({ planCode, status }),
    },
    user: {
      count: vi.fn(
        async (args: { where?: { role?: UserRole } }) =>
          args.where?.role === UserRole.SUPERVISOR ? supervisors : technicians,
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
  it('defines typed limits and feature flags for BASIC, PRO, and PRO_PLUS', () => {
    expect(PLAN_LIMITS.BASIC.limits).toEqual({
      maxProjects: 5,
      maxSupervisors: 1,
      maxTechnicians: 5,
      maxEvidencesPerMonth: 200,
    });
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
  it('returns plan, status, limits, real usage, and features for a tenant', async () => {
    const service = new EntitlementsService(
      createPrismaMock({ planCode: 'PRO', supervisors: 2, technicians: 7 }),
      createProjectsRepoMock(4, 120),
    );

    const result = await service.getTenantEntitlements('tenant-pro');

    expect(result).toEqual({
      plan: 'PRO',
      planName: 'PRO',
      status: 'ACTIVE',
      limits: PLAN_LIMITS.PRO.limits,
      usage: {
        projects: 4,
        supervisors: 2,
        technicians: 7,
        evidencesThisMonth: 120,
      },
      features: PLAN_LIMITS.PRO.features,
    });
  });

  it('throws 403 PLAN_LIMIT_REACHED when maxProjects is reached on BASIC, and allows unlimited on PRO_PLUS', async () => {
    const basicService = new EntitlementsService(
      createPrismaMock({ planCode: 'BASIC' }),
      createProjectsRepoMock(5, 10),
    );

    await expect(
      basicService.assertCanCreateProject('tenant-basic'),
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

  it('enforces maxSupervisors and maxTechnicians limits against the ADMIN tenant', async () => {
    const service = new EntitlementsService(
      createPrismaMock({ planCode: 'BASIC', supervisors: 1, technicians: 5 }),
      createProjectsRepoMock(1, 0),
    );

    await expect(
      service.assertCanAddMember('tenant-basic', 'SUPERVISOR'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxSupervisors',
      }),
    });

    await expect(
      service.assertCanAddMember('tenant-basic', 'TECHNICIAN'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxTechnicians',
      }),
    });
  });

  it('enforces maxEvidencesPerMonth limit on BASIC', async () => {
    const service = new EntitlementsService(
      createPrismaMock({ planCode: 'BASIC' }),
      createProjectsRepoMock(1, 200),
    );

    await expect(
      service.assertCanUploadEvidence('tenant-basic'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'PLAN_LIMIT_REACHED',
        limit: 'maxEvidencesPerMonth',
      }),
    });
  });

  it('throws 403 FEATURE_NOT_AVAILABLE when plan does not include a feature', async () => {
    const basicService = new EntitlementsService(
      createPrismaMock({ planCode: 'BASIC' }),
      createProjectsRepoMock(1, 0),
    );

    await expect(
      basicService.assertFeatureEnabled('tenant-basic', 'canUseQrCheckIn'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({
        code: 'FEATURE_NOT_AVAILABLE',
        feature: 'canUseQrCheckIn',
      }),
    });

    await expect(
      basicService.assertFeatureEnabled(
        'tenant-basic',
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
      basicService.assertFeatureEnabled('tenant-basic', 'customBranding'),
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
