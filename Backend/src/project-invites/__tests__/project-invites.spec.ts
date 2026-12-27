import {
  BadRequestException,
  type ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { EntitlementsService } from '../../billing/entitlements.service.js';
import { RolesGuard } from '../../core/guards/roles.guard.js';
import type {
  AuthenticatedRequest,
  AuthenticatedUser,
} from '../../core/types/authenticated-user.type.js';
import { ProjectInvitesController } from '../controllers/project-invites.controller.js';
import { QrPlanGuard } from '../guards/qr-plan.guard.js';
import type {
  ProjectInviteEntity,
  ProjectInvitesRepositoryPort,
  ProjectSummaryForInvite,
} from '../repositories/project-invites.repository.js';
import { ProjectInvitesService } from '../services/project-invites.service.js';
import { QrCodeService } from '../services/qr-code.service.js';
import {
  buildInviteJoinUrl,
  generateInviteCode,
  hashInviteCode,
  normalizeInviteCode,
} from '../utils/invite-code.util.js';

function createEntitlementsStub(plan: 'BASIC' | 'PRO' | 'PRO_PLUS') {
  const canUseQr = plan !== 'BASIC';
  return {
    assertCanGenerateQr: vi.fn(async () => {
      if (!canUseQr) {
        throw new ForbiddenException({
          code: 'PLAN_QR_NOT_ALLOWED',
          feature: 'canUseQrCheckIn',
          message:
            'La generación y descarga de códigos QR está disponible únicamente en los planes PRO y PRO PLUS.',
        });
      }
    }),
  } as unknown as EntitlementsService;
}

function createRepoFixture() {
  const projects: ProjectSummaryForInvite[] = [
    {
      id: 'prj-company-1',
      tenantId: 'company-1',
      code: 'PRJ-A01',
      name: 'Subestación Norte',
    },
    {
      id: 'prj-company-2',
      tenantId: 'company-2',
      code: 'PRJ-B01',
      name: 'Planta Sur',
    },
  ];
  const invites: ProjectInviteEntity[] = [];
  const members = new Set<string>();

  const repo: ProjectInvitesRepositoryPort = {
    findProjectInTenant: vi.fn(async (projectId, tenantId) => {
      return (
        projects.find(
          (p) =>
            p.tenantId === tenantId &&
            (p.id === projectId || p.code === projectId),
        ) ?? null
      );
    }),
    projectExistsOutsideTenant: vi.fn(async (projectId, tenantId) => {
      return projects.some(
        (p) =>
          p.tenantId !== tenantId &&
          (p.id === projectId || p.code === projectId),
      );
    }),
    createInvite: vi.fn(async (input) => {
      const now = new Date();
      const entity: ProjectInviteEntity = {
        id: `inv-${invites.length + 1}`,
        tenantId: input.tenantId,
        projectId: input.projectId,
        code: input.code,
        codeHash: input.codeHash,
        roleAssigned: input.roleAssigned,
        expiresAt: input.expiresAt,
        maxUses: input.maxUses,
        usesCount: 0,
        revokedAt: null,
        createdById: input.createdById,
        createdAt: now,
        updatedAt: now,
        project: projects.find((p) => p.id === input.projectId),
      };
      invites.unshift(entity);
      return entity;
    }),
    listByProject: vi.fn(async (projectId, tenantId) =>
      invites.filter(
        (i) => i.projectId === projectId && i.tenantId === tenantId,
      ),
    ),
    findByIdInProject: vi.fn(
      async (inviteId, projectId, tenantId) =>
        invites.find(
          (i) =>
            i.id === inviteId &&
            i.projectId === projectId &&
            i.tenantId === tenantId,
        ) ?? null,
    ),
    revokeInvite: vi.fn(async (inviteId, tenantId, revokedAt) => {
      const idx = invites.findIndex(
        (i) => i.id === inviteId && i.tenantId === tenantId,
      );
      if (idx === -1) return null;
      const updated: ProjectInviteEntity = {
        ...invites[idx],
        revokedAt: invites[idx].revokedAt ?? revokedAt,
      };
      invites[idx] = updated;
      return updated;
    }),
    findByCodeHash: vi.fn(
      async (codeHash) => invites.find((i) => i.codeHash === codeHash) ?? null,
    ),
    redeemInviteAtomically: vi.fn(async (input) => {
      const idx = invites.findIndex(
        (i) =>
          i.id === input.inviteId &&
          i.tenantId === input.tenantId &&
          i.revokedAt === null &&
          i.expiresAt.getTime() > input.now.getTime() &&
          i.usesCount < input.maxUses,
      );
      if (idx === -1) return false;
      invites[idx] = { ...invites[idx], usesCount: invites[idx].usesCount + 1 };
      members.add(`${input.projectId}:${input.userId}`);
      return true;
    }),
  };

  return { repo, invites, members };
}

function createGuardContext(
  handlerName: string,
  role: UserRole,
  tenantId = 'company-1',
): ExecutionContext {
  const proto = ProjectInvitesController.prototype as unknown as Record<
    string,
    unknown
  >;
  const handler = proto[handlerName];
  const req: Partial<AuthenticatedRequest> = {
    user: {
      userId: 'user-1',
      tenantId,
      role,
      email: 'user@company1.com',
    },
  };
  return {
    getHandler: () => handler,
    getClass: () => ProjectInvitesController,
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => ({}),
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
}

describe('ProjectInvitesModule (codes, QR plan gating, lifecycle, multi-tenancy)', () => {
  const adminC1: AuthenticatedUser = {
    userId: 'admin-1',
    tenantId: 'company-1',
    role: 'ADMIN',
    email: 'admin@company1.com',
  };
  const supervisorC1: AuthenticatedUser = {
    userId: 'sup-1',
    tenantId: 'company-1',
    role: 'SUPERVISOR',
    email: 'sup@company1.com',
  };
  const techC1: AuthenticatedUser = {
    userId: 'tech-1',
    tenantId: 'company-1',
    role: 'TECH',
    email: 'tech@company1.com',
  };
  const adminC2: AuthenticatedUser = {
    userId: 'admin-2',
    tenantId: 'company-2',
    role: 'ADMIN',
    email: 'admin@company2.com',
  };

  it('generates unambiguous hyphen-free codes, rejects local/invalid env URLs, and falls back to https://fieldtasker.onrender.com', () => {
    const prevFrontend = process.env['FRONTEND_URL'];
    const prevApp = process.env['APP_URL'];
    const prevAppFrontend = process.env['APP_FRONTEND_URL'];

    try {
      delete process.env['FRONTEND_URL'];
      delete process.env['APP_URL'];
      delete process.env['APP_FRONTEND_URL'];

      const code = generateInviteCode('obra');
      expect(code).toMatch(/^OBRA[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/);
      expect(code).not.toContain('-');

      const fallbackUrl = buildInviteJoinUrl(code);
      expect(fallbackUrl).toBe(
        `https://fieldtasker.onrender.com/join?code=${code}`,
      );
      expect(fallbackUrl).not.toContain('localhost');
      expect(fallbackUrl).not.toContain('fieldtasker.app');
      expect(normalizeInviteCode(fallbackUrl)).toBe(code);
      expect(normalizeInviteCode('FT-QR-B5002A-F291')).toBe('FTQRB5002AF291');
      expect(hashInviteCode(code)).toBe(
        hashInviteCode(`  ${code.toLowerCase()} `),
      );

      for (const localOrInvalid of [
        'http://localhost:4200',
        'http://127.0.0.1:4200',
        'http://0.0.0.0:4200',
        'http://mi-equipo.local',
        'http://[::1]:4200',
        'not-a-valid-url',
      ]) {
        process.env['FRONTEND_URL'] = localOrInvalid;
        expect(buildInviteJoinUrl(code)).toBe(
          `https://fieldtasker.onrender.com/join?code=${code}`,
        );
      }

      process.env['FRONTEND_URL'] =
        'http://localhost:4200, https://portal.fieldtasker.co///';
      expect(buildInviteJoinUrl('FT-QR-B5002A-F291')).toBe(
        'https://portal.fieldtasker.co/join?code=FTQRB5002AF291',
      );

      delete process.env['FRONTEND_URL'];
      process.env['APP_URL'] = 'https://portal.fieldtasker.co///';
      expect(buildInviteJoinUrl('FT-QR-B5002A-F291')).toBe(
        'https://portal.fieldtasker.co/join?code=FTQRB5002AF291',
      );

      process.env['FRONTEND_URL'] = 'https://fieldtasker.onrender.com/';
      expect(buildInviteJoinUrl(code)).toBe(
        `https://fieldtasker.onrender.com/join?code=${code}`,
      );
    } finally {
      if (prevFrontend === undefined) delete process.env['FRONTEND_URL'];
      else process.env['FRONTEND_URL'] = prevFrontend;
      if (prevApp === undefined) delete process.env['APP_URL'];
      else process.env['APP_URL'] = prevApp;
      if (prevAppFrontend === undefined) delete process.env['APP_FRONTEND_URL'];
      else process.env['APP_FRONTEND_URL'] = prevAppFrontend;
    }
  });

  it('allows BASIC plan to create alphanumeric invites without QR, but blocks QR generation with 403 PLAN_QR_NOT_ALLOWED', async () => {
    const { repo } = createRepoFixture();
    const entitlements = createEntitlementsStub('BASIC');
    const qrService = new QrCodeService();
    const service = new ProjectInvitesService(repo, entitlements, qrService);

    const invite = await service.createInvite(adminC1, 'prj-company-1', {
      roleAssigned: 'TECH',
      maxUses: 5,
      includeQr: false,
    });
    expect(invite.code).toBeTruthy();
    expect(invite.qrDataUrl).toBeUndefined();
    expect(invite.status).toBe('ACTIVE');

    await expect(
      service.createInvite(adminC1, 'prj-company-1', {
        includeQr: true,
      }),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'PLAN_QR_NOT_ALLOWED' },
    });

    await expect(
      service.getInviteQr(adminC1, 'prj-company-1', invite.id),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'PLAN_QR_NOT_ALLOWED' },
    });

    const guard = new QrPlanGuard(entitlements);
    await expect(
      guard.canActivate(createGuardContext('getInviteQr', 'ADMIN')),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'PLAN_QR_NOT_ALLOWED' },
    });
  });

  it('allows PRO and PRO_PLUS plans to generate invite code and valid PNG QR buffers', async () => {
    for (const plan of ['PRO', 'PRO_PLUS'] as const) {
      const { repo } = createRepoFixture();
      const entitlements = createEntitlementsStub(plan);
      const service = new ProjectInvitesService(
        repo,
        entitlements,
        new QrCodeService(),
      );

      const invite = await service.createInvite(supervisorC1, 'prj-company-1', {
        roleAssigned: 'SUPERVISOR',
        includeQr: true,
      });
      expect(invite.qrDataUrl?.startsWith('data:image/png;base64,')).toBe(true);
      expect(invite.roleAssigned).toBe('SUPERVISOR');

      const qrResult = await service.getInviteQr(
        supervisorC1,
        'prj-company-1',
        invite.id,
      );
      // Verify PNG magic signature (89 50 4E 47)
      expect(qrResult.pngBuffer.subarray(0, 4).toString('hex')).toBe('89504e47');
      expect(qrResult.jsonPayload.mimeType).toBe('image/png');
      expect(
        qrResult.jsonPayload.qrBase64.startsWith('data:image/png;base64,'),
      ).toBe(true);
    }
  });

  it('rejects expired, revoked, and exhausted invites cleanly during redeem and QR generation', async () => {
    const { repo, invites, members } = createRepoFixture();
    const service = new ProjectInvitesService(
      repo,
      createEntitlementsStub('PRO'),
      new QrCodeService(),
    );

    const valid = await service.createInvite(adminC1, 'prj-company-1', {
      maxUses: 1,
    });
    const redeemed = await service.redeemInvite(techC1, { code: valid.joinUrl });
    expect(redeemed.redeemed).toBe(true);
    expect(redeemed.usesCount).toBe(1);
    expect(members.has('prj-company-1:tech-1')).toBe(true);

    // Exhausted
    await expect(
      service.redeemInvite(techC1, { code: valid.code }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.getInviteQr(adminC1, 'prj-company-1', valid.id),
    ).rejects.toMatchObject({ response: { code: 'INVITE_EXHAUSTED' } });

    // Revoked
    const toRevoke = await service.createInvite(adminC1, 'prj-company-1', {
      maxUses: 5,
    });
    const revoked = await service.revokeInvite(
      adminC1,
      'prj-company-1',
      toRevoke.id,
    );
    expect(revoked.status).toBe('REVOKED');
    await expect(
      service.redeemInvite(techC1, { code: toRevoke.code }),
    ).rejects.toMatchObject({ response: { code: 'INVITE_REVOKED' } });
    await expect(
      service.getInviteQr(adminC1, 'prj-company-1', toRevoke.id),
    ).rejects.toMatchObject({ response: { code: 'INVITE_REVOKED' } });

    // Expired
    const expired = await service.createInvite(adminC1, 'prj-company-1', {
      maxUses: 5,
    });
    const expIdx = invites.findIndex((i) => i.id === expired.id);
    invites[expIdx] = {
      ...invites[expIdx],
      expiresAt: new Date(Date.now() - 60_000),
    };
    await expect(
      service.redeemInvite(techC1, { code: expired.code }),
    ).rejects.toMatchObject({ response: { code: 'INVITE_EXPIRED' } });
    await expect(
      service.getInviteQr(adminC1, 'prj-company-1', expired.id),
    ).rejects.toMatchObject({ response: { code: 'INVITE_EXPIRED' } });
  });

  it('blocks cross-company access on create, list, revoke, QR, and redeem with 403', async () => {
    const { repo } = createRepoFixture();
    const service = new ProjectInvitesService(
      repo,
      createEntitlementsStub('PRO'),
      new QrCodeService(),
    );

    const invite = await service.createInvite(adminC1, 'prj-company-1', {});

    await expect(
      service.createInvite(adminC2, 'prj-company-1', {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.listInvites(adminC2, 'prj-company-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.revokeInvite(adminC2, 'prj-company-1', invite.id),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.getInviteQr(adminC2, 'prj-company-1', invite.id),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.redeemInvite(adminC2, { code: invite.code }),
    ).rejects.toMatchObject({ response: { code: 'INVITE_TENANT_MISMATCH' } });
  });

  it('enforces @Roles metadata on ProjectInvitesController (TECH denied on management/QR, allowed on redeem)', () => {
    const guard = new RolesGuard(new Reflector());

    for (const handler of [
      'createInvite',
      'listInvites',
      'revokeInvite',
      'getInviteQr',
    ]) {
      expect(
        guard.canActivate(createGuardContext(handler, 'ADMIN')),
      ).toBe(true);
      expect(
        guard.canActivate(createGuardContext(handler, 'SUPERVISOR')),
      ).toBe(true);
      expect(() =>
        guard.canActivate(createGuardContext(handler, 'TECH')),
      ).toThrow(ForbiddenException);
    }

    for (const role of ['ADMIN', 'SUPERVISOR', 'TECH'] as const) {
      expect(
        guard.canActivate(createGuardContext('redeemInvite', role)),
      ).toBe(true);
    }
  });
});
