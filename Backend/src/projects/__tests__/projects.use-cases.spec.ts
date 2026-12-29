import { describe, expect, it, vi } from 'vitest';
import { CreateProjectTaskUseCase } from '../application/use-cases/create-project-task.use-case.js';
import { CreateProjectUseCase } from '../application/use-cases/create-project.use-case.js';
import { DeleteProjectUseCase } from '../application/use-cases/delete-project.use-case.js';
import { GetProjectDetailUseCase } from '../application/use-cases/get-project-detail.use-case.js';
import { JoinProjectByInviteUseCase } from '../application/use-cases/join-project-by-invite.use-case.js';
import { RotateProjectQrUseCase } from '../application/use-cases/rotate-project-qr.use-case.js';
import { UpdateProjectUseCase } from '../application/use-cases/update-project.use-case.js';
import { UpdateTaskStatusUseCase } from '../application/use-cases/update-task-status.use-case.js';
import { UploadProjectEvidenceUseCase } from '../application/use-cases/upload-project-evidence.use-case.js';
import type {
  ProjectActor,
  ProjectRecord,
} from '../domain/entities/project.entity.js';
import { ProjectForbiddenError } from '../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../domain/ports/projects.repository.port.js';

function createSampleProject(tenantId = 'tenant-1'): ProjectRecord {
  const now = '2026-12-25T12:00:00.000Z';
  return {
    id: 'torre-norte',
    tenantId,
    code: 'PRJ-4092',
    name: 'Instalación Torre Norte',
    clientName: 'Consorcio Norte S.A.S.',
    description: 'Despliegue CCTV y fibra óptica.',
    status: 'ACTIVE',
    qrInviteCode: 'FT-QR-4092',
    assignedMemberIds: ['sup-1', 'tech-1'],
    location: {
      address: 'Calle 127 #15-40',
      city: 'Bogotá',
      country: 'Colombia',
      latitude: 4.7039,
      longitude: -74.0417,
      referenceNotes: 'Portería contratistas',
    },
    crewMembers: [
      {
        userId: 'tech-1',
        fullName: 'Luis Técnico',
        email: 'luis@tenant1.com',
        phone: '+573001112233',
        role: 'TECH',
        isActive: true,
      },
    ],
    tasks: [
      {
        id: 'tsk-1',
        title: 'Montaje cámaras',
        description: 'Domo IP',
        status: 'IN_PROGRESS',
        assignedToUserId: 'tech-1',
        assignedToName: 'Luis Técnico',
        updatedAt: now,
      },
      {
        id: 'tsk-2',
        title: 'Certificación fibra',
        description: 'OTDR',
        status: 'PENDING',
        assignedToUserId: 'tech-other',
        assignedToName: 'Otro Técnico',
        updatedAt: now,
      },
    ],
    actas: [],
    evidences: [],
    activities: [],
    tenantContext: {
      tenantId,
      companyName: 'Redes Norte S.A.S.',
      planCode: 'PRO',
      subscriptionStatus: 'ACTIVE',
    },
    createdAt: now,
    updatedAt: now,
  };
}

function createRepoMock(project: ProjectRecord): ProjectsRepositoryPort {
  return {
    listByTenant: vi.fn().mockResolvedValue([project]),
    findByIdInTenant: vi.fn(async (id: string, tenantId: string) =>
      id === project.id && tenantId === project.tenantId ? project : null,
    ),
    existsOutsideTenant: vi.fn(
      async (id: string, tenantId: string) =>
        id === project.id && tenantId !== project.tenantId,
    ),
    createInTenant: vi.fn().mockResolvedValue(project),
    updateInTenant: vi.fn().mockResolvedValue(project),
    deleteInTenant: vi.fn().mockResolvedValue(true),
    createTaskInTenant: vi.fn().mockResolvedValue(project.tasks[0]),
    updateTaskStatusInTenant: vi.fn().mockResolvedValue({
      ...project.tasks[0],
      status: 'COMPLETED',
    }),
    addEvidenceInTenant: vi.fn().mockResolvedValue({
      id: 'evd-1',
      title: 'Foto rack',
      fileName: 'rack.webp',
      mimeType: 'image/webp',
      sizeBytes: 210_000,
      uploadedByName: 'luis@tenant1.com',
      uploadedAt: '2026-12-25T12:00:00.000Z',
      taskId: 'tsk-1',
    }),
    rotateQrInviteCodeInTenant: vi.fn().mockResolvedValue('FT-QR-NEW'),
  };
}

describe('Projects RBAC & multi-tenant enforcement', () => {
  const admin: ProjectActor = {
    userId: 'admin-1',
    tenantId: 'tenant-1',
    role: 'ADMIN',
    email: 'admin@tenant1.com',
  };
  const supervisor: ProjectActor = {
    userId: 'sup-1',
    tenantId: 'tenant-1',
    role: 'SUPERVISOR',
    email: 'sup@tenant1.com',
  };
  const tech: ProjectActor = {
    userId: 'tech-1',
    tenantId: 'tenant-1',
    role: 'TECH',
    email: 'luis@tenant1.com',
  };
  const otherTenantAdmin: ProjectActor = {
    userId: 'admin-2',
    tenantId: 'tenant-2',
    role: 'ADMIN',
    email: 'admin@tenant2.com',
  };

  it('blocks cross-tenant access with ProjectForbiddenError (403) and filters sensitive fields by role', async () => {
    const repo = createRepoMock(createSampleProject('tenant-1'));
    const useCase = new GetProjectDetailUseCase(repo);

    await expect(
      useCase.execute(otherTenantAdmin, 'torre-norte'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    const adminDetail = await useCase.execute(admin, 'torre-norte');
    expect(adminDetail.qrInviteCode).toBe('FT-QR-4092');
    expect(adminDetail.tenantContext.planCode).toBe('PRO');
    expect(adminDetail.permissions.canManageSettings).toBe(true);
    expect(adminDetail.permissions.canManageBilling).toBe(true);

    const supervisorDetail = await useCase.execute(supervisor, 'torre-norte');
    expect(supervisorDetail.qrInviteCode).toBeNull();
    expect(supervisorDetail.tenantContext.planCode).toBeNull();
    expect(supervisorDetail.permissions.canAssignTasks).toBe(true);
    expect(supervisorDetail.permissions.canEditProject).toBe(false);
    expect(supervisorDetail.permissions.canManageSettings).toBe(false);

    const techDetail = await useCase.execute(tech, 'torre-norte');
    expect(techDetail.qrInviteCode).toBeNull();
    expect(techDetail.pendingMembers).toEqual([]);
    expect(techDetail.tenantContext.planCode).toBeNull();
    expect(techDetail.permissions.canAssignTasks).toBe(false);
    expect(techDetail.permissions.canManageMembers).toBe(false);
    expect(techDetail.permissions.canUpdateAssignedTaskStatus).toBe(true);
    expect(techDetail.permissions.canUploadEvidence).toBe(true);
  });

  it('forbids SUPERVISOR and TECH from creating, modifying, deleting projects or rotating QR', async () => {
    const repo = createRepoMock(createSampleProject());

    for (const actor of [supervisor, tech]) {
      await expect(
        new CreateProjectUseCase(repo).execute(actor, {
          name: 'Nuevo',
          clientName: 'Cliente',
        }),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);

      await expect(
        new UpdateProjectUseCase(repo).execute(actor, 'torre-norte', {
          name: 'Hack',
        }),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);

      await expect(
        new DeleteProjectUseCase(repo).execute(actor, 'torre-norte'),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);

      await expect(
        new RotateProjectQrUseCase(repo).execute(actor, 'torre-norte'),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);
    }
  });

  it('allows SUPERVISOR to assign tasks while forbidding TECH from assigning tasks', async () => {
    const repo = createRepoMock(createSampleProject());
    const useCase = new CreateProjectTaskUseCase(repo);

    await expect(
      useCase.execute(supervisor, 'torre-norte', {
        title: 'Revisar canalización',
      }),
    ).resolves.toBeDefined();

    await expect(
      useCase.execute(tech, 'torre-norte', {
        title: 'No permitido para técnico',
      }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);
  });

  it('allows TECH to update own assigned task and upload evidence, but blocks updating other tech tasks', async () => {
    const repo = createRepoMock(createSampleProject());
    const statusUseCase = new UpdateTaskStatusUseCase(repo);
    const evidenceUseCase = new UploadProjectEvidenceUseCase(repo);

    await expect(
      statusUseCase.execute(tech, 'torre-norte', 'tsk-1', {
        status: 'COMPLETED',
      }),
    ).resolves.toMatchObject({ status: 'COMPLETED' });

    await expect(
      statusUseCase.execute(tech, 'torre-norte', 'tsk-2', {
        status: 'COMPLETED',
      }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      evidenceUseCase.execute(tech, 'torre-norte', {
        title: 'Foto rack',
        fileName: 'rack.webp',
        mimeType: 'image/webp',
        sizeBytes: 210_000,
        taskId: 'tsk-1',
      }),
    ).resolves.toMatchObject({ fileName: 'rack.webp' });
  });

  it('allows TECH and invited SUPERVISOR to join via QR, 6-digit plate, or invite URL without payment', async () => {
    const repo = createRepoMock(createSampleProject('tenant-1'));
    const findInviteByCodeMock = vi.fn().mockResolvedValue({
      projectId: 'torre-norte',
      projectCode: 'PRJ-4092',
      projectName: 'Instalación Torre Norte',
      tenantId: 'tenant-1',
      companyName: 'Redes Norte S.A.S.',
      tenantActive: true,
      qrInviteCode: 'FT-QR-4092',
      invitePlateCode: '409218',
    });
    repo.findInviteByCode = findInviteByCodeMock;
    repo.registerInvitedMember = vi.fn(async (input) => ({
      userId: 'user-joined-1',
      tenantId: input.tenantId,
      email: input.email,
      fullName: input.fullName,
      role: input.role,
    }));

    const joinUseCase = new JoinProjectByInviteUseCase(repo);

    const preview = await joinUseCase.resolveInvite(
      'https://fieldtasker.onrender.com/unirse/409218',
    );
    expect(preview.requiresPayment).toBe(false);
    expect(preview.invitePlateCode).toBe('409218');
    expect(findInviteByCodeMock).toHaveBeenCalledWith('409218');

    const techJoin = await joinUseCase.join({
      inviteCode: '409218',
      fullName: 'Pedro Técnico',
      email: 'pedro@campo.co',
      phone: '+573001112233',
      password: 'Password123!',
    });
    expect(techJoin.role).toBe('TECH');
    expect(techJoin.membershipStatus).toBe('PENDING');
    expect(techJoin.plate).toBe('409218');
    expect(techJoin.requiresPayment).toBe(false);

    const supervisorJoin = await joinUseCase.join({
      inviteCode: 'FT-QR-4092',
      fullName: 'Marta Supervisora',
      email: 'marta@campo.co',
      phone: '+573001112244',
      password: 'Password123!',
      role: 'SUPERVISOR',
    });
    expect(supervisorJoin.role).toBe('SUPERVISOR');
    expect(supervisorJoin.membershipStatus).toBe('PENDING');
    expect(supervisorJoin.requiresPayment).toBe(false);
    expect(findInviteByCodeMock).toHaveBeenLastCalledWith('FTQR4092');
    expect(preview.qrInviteCode).toBe('FTQR4092');

    // When invite pins assignedRole, client cannot elevate to SUPERVISOR or ADMIN
    findInviteByCodeMock.mockResolvedValueOnce({
      projectId: 'torre-norte',
      projectCode: 'PRJ-4092',
      projectName: 'Instalación Torre Norte',
      tenantId: 'tenant-1',
      companyName: 'Redes Norte S.A.S.',
      tenantActive: true,
      qrInviteCode: 'FTQR4092',
      invitePlateCode: '409218',
      inviteId: 'inv-pinned',
      assignedRole: 'TECH',
    });
    const pinnedJoin = await joinUseCase.join({
      inviteCode: 'FTQR4092',
      fullName: 'Carlos Intento',
      email: 'carlos@campo.co',
      phone: '+573001112255',
      password: 'Password123!',
      role: 'SUPERVISOR',
    });
    expect(pinnedJoin.role).toBe('TECH');
    expect(pinnedJoin.membershipStatus).toBe('PENDING');
  });
});
