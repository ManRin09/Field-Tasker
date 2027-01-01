import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { RolesGuard } from '../../core/guards/roles.guard.js';
import type { AuthenticatedRequest } from '../../core/types/authenticated-user.type.js';
import { CreateProjectTaskUseCase } from '../application/use-cases/create-project-task.use-case.js';
import { CreateProjectUseCase } from '../application/use-cases/create-project.use-case.js';
import { DeleteProjectTaskUseCase } from '../application/use-cases/delete-project-task.use-case.js';
import { DeleteProjectUseCase } from '../application/use-cases/delete-project.use-case.js';
import { GetProjectDetailUseCase } from '../application/use-cases/get-project-detail.use-case.js';
import { ListProjectsUseCase } from '../application/use-cases/list-projects.use-case.js';
import { ListTasksUseCase } from '../application/use-cases/list-tasks.use-case.js';
import { ManageProjectMembersUseCase } from '../application/use-cases/manage-project-members.use-case.js';
import { SubmitTaskFormResponseUseCase } from '../application/use-cases/submit-task-form-response.use-case.js';
import { UpdateProjectUseCase } from '../application/use-cases/update-project.use-case.js';
import { UpdateTaskStatusUseCase } from '../application/use-cases/update-task-status.use-case.js';
import { UploadProjectEvidenceUseCase } from '../application/use-cases/upload-project-evidence.use-case.js';
import type {
  ProjectActor,
  ProjectRecord,
} from '../domain/entities/project.entity.js';
import {
  InvalidTaskStatusTransitionError,
  ProjectForbiddenError,
} from '../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../domain/ports/projects.repository.port.js';
import { PrismaProjectsRepository } from '../infrastructure/persistence/prisma-projects.repository.js';
import type { PrismaService } from '../../shared/prisma/prisma.service.js';
import { ProjectsController } from '../presentation/controllers/projects.controller.js';
import {
  UpdateProjectMemberActiveRequestDto,
  UpdateProjectMemberRoleRequestDto,
} from '../presentation/dto/project-requests.dto.js';
import { TasksController } from '../presentation/controllers/tasks.controller.js';

function buildFixtureProjects(): {
  assignedProject: ProjectRecord;
  unassignedProject: ProjectRecord;
  otherTenantProject: ProjectRecord;
} {
  const now = '2026-12-26T15:00:00.000Z';
  const baseLocation = {
    address: 'Cra 15 #93-40',
    city: 'Bogotá',
    country: 'Colombia',
    latitude: null,
    longitude: null,
    referenceNotes: '',
  };
  const tenantOneContext = {
    tenantId: 'company-1',
    companyName: 'Redes Norte S.A.S.',
    planCode: 'PRO' as const,
    subscriptionStatus: 'ACTIVE',
  };

  const assignedProject: ProjectRecord = {
    id: 'prj-assigned',
    tenantId: 'company-1',
    code: 'PRJ-A01',
    name: 'Torre Norte',
    clientName: 'Cliente A',
    description: 'CCTV',
    status: 'ACTIVE',
    qrInviteCode: 'FT-QR-A01',
    location: baseLocation,
    assignedMemberIds: ['sup-1', 'tech-1'],
    crewMembers: [
      {
        userId: 'tech-1',
        fullName: 'Luis Técnico',
        email: 'tech1@company1.com',
        phone: '+573001112233',
        role: 'TECH',
        isActive: true,
      },
    ],
    tasks: [
      {
        id: 'tsk-assigned',
        projectId: 'prj-assigned',
        title: 'Instalar cámara 1',
        description: 'Domo IP',
        status: 'IN_PROGRESS',
        assignedToUserId: 'tech-1',
        assignedToName: 'Luis Técnico',
        formResponses: [],
        updatedAt: now,
      },
      {
        id: 'tsk-completed',
        projectId: 'prj-assigned',
        title: 'Ponchar patch panel',
        description: 'Cat6A',
        status: 'COMPLETED',
        assignedToUserId: 'tech-1',
        assignedToName: 'Luis Técnico',
        formResponses: [],
        updatedAt: now,
      },
      {
        id: 'tsk-other-tech',
        projectId: 'prj-assigned',
        title: 'Configurar NVR',
        description: 'RAID 5',
        status: 'PENDING',
        assignedToUserId: 'tech-2',
        assignedToName: 'Carlos Técnico',
        formResponses: [],
        updatedAt: now,
      },
    ],
    actas: [],
    evidences: [],
    activities: [],
    tenantContext: tenantOneContext,
    createdAt: now,
    updatedAt: now,
  };

  const unassignedProject: ProjectRecord = {
    ...assignedProject,
    id: 'prj-unassigned',
    code: 'PRJ-B02',
    name: 'Subestación Sur',
    assignedMemberIds: ['sup-1', 'tech-2'],
    tasks: [
      {
        id: 'tsk-unassigned-proj',
        projectId: 'prj-unassigned',
        title: 'Revisar tablero',
        description: 'Media tensión',
        status: 'PENDING',
        assignedToUserId: null,
        assignedToName: null,
        formResponses: [],
        updatedAt: now,
      },
    ],
  };

  const otherTenantProject: ProjectRecord = {
    ...assignedProject,
    id: 'prj-other-company',
    tenantId: 'company-2',
    code: 'PRJ-C03',
    name: 'Planta Ajena',
    assignedMemberIds: [],
    tasks: [
      {
        id: 'tsk-other-company',
        projectId: 'prj-other-company',
        title: 'Tarea empresa 2',
        description: '',
        status: 'PENDING',
        assignedToUserId: null,
        assignedToName: null,
        formResponses: [],
        updatedAt: now,
      },
    ],
    tenantContext: {
      tenantId: 'company-2',
      companyName: 'Otra Empresa S.A.S.',
      planCode: 'LITE',
      subscriptionStatus: 'ACTIVE',
    },
  };

  return { assignedProject, unassignedProject, otherTenantProject };
}

function createInMemoryRepo(projects: readonly ProjectRecord[]): ProjectsRepositoryPort {
  return {
    listByTenant: vi.fn(async (tenantId: string) =>
      projects.filter((project) => project.tenantId === tenantId),
    ),
    findByIdInTenant: vi.fn(async (projectId: string, tenantId: string) => {
      return (
        projects.find(
          (project) => project.id === projectId && project.tenantId === tenantId,
        ) ?? null
      );
    }),
    existsOutsideTenant: vi.fn(async (projectId: string, tenantId: string) =>
      projects.some(
        (project) => project.id === projectId && project.tenantId !== tenantId,
      ),
    ),
    createInTenant: vi.fn(async (input) => ({
      ...projects[0],
      id: 'prj-new',
      tenantId: input.tenantId,
      name: input.name,
    })),
    updateInTenant: vi.fn(async (projectId, tenantId) => {
      return (
        projects.find(
          (project) => project.id === projectId && project.tenantId === tenantId,
        ) ?? null
      );
    }),
    deleteInTenant: vi.fn(async (projectId, tenantId) =>
      projects.some(
        (project) => project.id === projectId && project.tenantId === tenantId,
      ),
    ),
    createTaskInTenant: vi.fn(async (projectId, tenantId, input) => {
      const exists = projects.some(
        (project) => project.id === projectId && project.tenantId === tenantId,
      );
      if (!exists) return null;
      return {
        id: 'tsk-created',
        projectId,
        title: input.title,
        description: input.description,
        status: 'PENDING' as const,
        assignedToUserId: input.assignedToUserId,
        assignedToName: null,
        formResponses: [],
        updatedAt: '2026-12-26T15:00:00.000Z',
      };
    }),
    updateTaskStatusInTenant: vi.fn(async (projectId, tenantId, taskId, status) => {
      const project = projects.find(
        (item) => item.id === projectId && item.tenantId === tenantId,
      );
      const task = project?.tasks.find((item) => item.id === taskId);
      if (!task) return null;
      return { ...task, status };
    }),
    addEvidenceInTenant: vi.fn(async (projectId, tenantId, input) => {
      const project = projects.find(
        (item) => item.id === projectId && item.tenantId === tenantId,
      );
      if (!project) return null;
      return {
        id: 'evd-new',
        title: input.title,
        fileName: input.fileName,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        uploadedByName: input.uploadedByName,
        uploadedAt: '2026-12-26T15:00:00.000Z',
        taskId: input.taskId,
      };
    }),
    rotateQrInviteCodeInTenant: vi.fn(async () => 'FT-QR-NEW'),
    findTaskByIdInTenant: vi.fn(async (taskId: string, tenantId: string) => {
      for (const project of projects) {
        if (project.tenantId !== tenantId) continue;
        const task = project.tasks.find((item) => item.id === taskId);
        if (task) return { project, task };
      }
      return null;
    }),
    existsTaskOutsideTenant: vi.fn(async (taskId: string, tenantId: string) =>
      projects.some(
        (project) =>
          project.tenantId !== tenantId &&
          project.tasks.some((item) => item.id === taskId),
      ),
    ),
    addTaskFormResponseInTenant: vi.fn(
      async (projectId, tenantId, taskId, input) => {
        const project = projects.find(
          (item) => item.id === projectId && item.tenantId === tenantId,
        );
        const task = project?.tasks.find((item) => item.id === taskId);
        if (!task) return null;
        return {
          id: 'frm-1',
          taskId,
          formName: input.formName,
          answers: input.answers,
          notes: input.notes,
          submittedByUserId: input.submittedByUserId,
          submittedByName: input.submittedByName,
          submittedAt: '2026-12-26T15:00:00.000Z',
        };
      },
    ),
    deleteTaskInTenant: vi.fn(async (projectId, tenantId, taskId) =>
      projects.some(
        (project) =>
          project.id === projectId &&
          project.tenantId === tenantId &&
          project.tasks.some((item) => item.id === taskId),
      ),
    ),
  };
}

function createControllerGuardContext(
  controllerClass: new (...args: never[]) => unknown,
  handlerName: string,
  role: UserRole,
): ExecutionContext {
  const proto = controllerClass.prototype as Record<string, unknown>;
  const handler = proto[handlerName];
  if (typeof handler !== 'function') {
    throw new Error(`Handler "${handlerName}" not found on ${controllerClass.name}`);
  }
  const request: Partial<AuthenticatedRequest> = {
    user: {
      userId: 'user-1',
      tenantId: 'company-1',
      role,
      email: `${role.toLowerCase()}@company1.com`,
    },
  };
  return {
    getHandler: () => handler,
    getClass: () => controllerClass,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({}),
      getNext: () => undefined,
    }),
  } as unknown as ExecutionContext;
}

describe('RBAC Permission Matrix (Projects & Tasks)', () => {
  const admin: ProjectActor = {
    userId: 'admin-1',
    tenantId: 'company-1',
    role: 'ADMIN',
    email: 'admin@company1.com',
  };
  const supervisor: ProjectActor = {
    userId: 'sup-1',
    tenantId: 'company-1',
    role: 'SUPERVISOR',
    email: 'sup@company1.com',
  };
  const tech: ProjectActor = {
    userId: 'tech-1',
    tenantId: 'company-1',
    role: 'TECH',
    email: 'tech1@company1.com',
  };

  it('restricts TECH to reading only assigned projects and blocks project mutations', async () => {
    const { assignedProject, unassignedProject, otherTenantProject } =
      buildFixtureProjects();
    const repo = createInMemoryRepo([
      assignedProject,
      unassignedProject,
      otherTenantProject,
    ]);

    const visibleForTech = await new ListProjectsUseCase(repo).execute(tech);
    expect(visibleForTech.map((p) => p.id)).toEqual(['prj-assigned']);

    const visibleForSupervisor = await new ListProjectsUseCase(repo).execute(
      supervisor,
    );
    expect(visibleForSupervisor.map((p) => p.id)).toEqual([
      'prj-assigned',
      'prj-unassigned',
    ]);

    await expect(
      new GetProjectDetailUseCase(repo).execute(tech, 'prj-assigned'),
    ).resolves.toMatchObject({ id: 'prj-assigned' });

    await expect(
      new GetProjectDetailUseCase(repo).execute(tech, 'prj-unassigned'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    for (const restrictedActor of [tech, supervisor]) {
      await expect(
        new CreateProjectUseCase(repo).execute(restrictedActor, {
          name: 'Proyecto Prohibido',
        }),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);

      await expect(
        new UpdateProjectUseCase(repo).execute(restrictedActor, 'prj-assigned', {
          name: 'Editado Prohibido',
        }),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);

      await expect(
        new DeleteProjectUseCase(repo).execute(restrictedActor, 'prj-assigned'),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);
    }
  });

  it('enforces TECH task permissions: forbidden create/delete, allowed respond only on assigned tasks, valid status transitions', async () => {
    const { assignedProject, unassignedProject, otherTenantProject } =
      buildFixtureProjects();
    const repo = createInMemoryRepo([
      assignedProject,
      unassignedProject,
      otherTenantProject,
    ]);

    // TECH cannot create or delete tasks
    await expect(
      new CreateProjectTaskUseCase(repo).execute(tech, 'prj-assigned', {
        title: 'Tarea no autorizada',
      }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      new DeleteProjectTaskUseCase(repo).executeByTaskId(tech, 'tsk-assigned'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    // TECH only lists assigned tasks
    const techTasks = await new ListTasksUseCase(repo).execute(tech);
    expect(techTasks.map((t) => t.id)).toEqual([
      'tsk-assigned',
      'tsk-completed',
    ]);

    // TECH CAN respond to assigned task: status, form-responses, evidence
    await expect(
      new UpdateTaskStatusUseCase(repo).executeByTaskId(tech, 'tsk-assigned', {
        status: 'COMPLETED',
      }),
    ).resolves.toMatchObject({ id: 'tsk-assigned', status: 'COMPLETED' });

    await expect(
      new SubmitTaskFormResponseUseCase(repo).executeByTaskId(
        tech,
        'tsk-assigned',
        {
          formName: 'Checklist CCTV',
          answers: { camaraEnfocada: true, voltajeV: 12.2 },
          notes: 'Sin novedades',
        },
      ),
    ).resolves.toMatchObject({ taskId: 'tsk-assigned', formName: 'Checklist CCTV' });

    await expect(
      new UploadProjectEvidenceUseCase(repo).executeForTask(
        tech,
        'tsk-assigned',
        {
          title: 'Foto instalación',
          fileName: 'cam1.webp',
          mimeType: 'image/webp',
          sizeBytes: 150_000,
        },
      ),
    ).resolves.toMatchObject({ taskId: 'tsk-assigned', fileName: 'cam1.webp' });

    // TECH CANNOT transition COMPLETED -> PENDING directly (400)
    await expect(
      new UpdateTaskStatusUseCase(repo).executeByTaskId(tech, 'tsk-completed', {
        status: 'PENDING',
      }),
    ).rejects.toBeInstanceOf(InvalidTaskStatusTransitionError);

    // TECH CANNOT respond to another tech's task or unassigned project's task
    for (const forbiddenTaskId of ['tsk-other-tech', 'tsk-unassigned-proj']) {
      await expect(
        new UpdateTaskStatusUseCase(repo).executeByTaskId(
          tech,
          forbiddenTaskId,
          { status: 'IN_PROGRESS' },
        ),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);

      await expect(
        new SubmitTaskFormResponseUseCase(repo).executeByTaskId(
          tech,
          forbiddenTaskId,
          { answers: { ok: true } },
        ),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);

      await expect(
        new UploadProjectEvidenceUseCase(repo).executeForTask(
          tech,
          forbiddenTaskId,
          {
            title: 'No permitido',
            fileName: 'x.webp',
            mimeType: 'image/webp',
            sizeBytes: 50_000,
          },
        ),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);
    }
  });

  it('enforces SUPERVISOR and ADMIN task permissions plus cross-company isolation', async () => {
    const { assignedProject, unassignedProject, otherTenantProject } =
      buildFixtureProjects();
    const repo = createInMemoryRepo([
      assignedProject,
      unassignedProject,
      otherTenantProject,
    ]);

    // SUPERVISOR can create tasks & respond to tasks in own company
    await expect(
      new CreateProjectTaskUseCase(repo).execute(supervisor, 'prj-unassigned', {
        title: 'Inspección tablero',
      }),
    ).resolves.toMatchObject({ title: 'Inspección tablero' });

    await expect(
      new SubmitTaskFormResponseUseCase(repo).executeByTaskId(
        supervisor,
        'tsk-other-tech',
        { answers: { revisionOk: true } },
      ),
    ).resolves.toMatchObject({ taskId: 'tsk-other-tech' });

    // SUPERVISOR can delete tasks in approved projects
    await expect(
      new DeleteProjectTaskUseCase(repo).executeByTaskId(
        supervisor,
        'tsk-assigned',
      ),
    ).resolves.toEqual({ deleted: true, taskId: 'tsk-assigned' });

    // ADMIN can delete tasks in own company
    await expect(
      new DeleteProjectTaskUseCase(repo).executeByTaskId(admin, 'tsk-assigned'),
    ).resolves.toEqual({ deleted: true, taskId: 'tsk-assigned' });

    // Cross-company operations always fail with 403 ProjectForbiddenError
    await expect(
      new UpdateProjectUseCase(repo).execute(admin, 'prj-other-company', {
        name: 'Cross Tenant',
      }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      new DeleteProjectUseCase(repo).execute(admin, 'prj-other-company'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      new CreateProjectTaskUseCase(repo).execute(
        supervisor,
        'prj-other-company',
        { title: 'Cross Tenant Task' },
      ),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      new UpdateTaskStatusUseCase(repo).executeByTaskId(
        admin,
        'tsk-other-company',
        { status: 'IN_PROGRESS' },
      ),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      new SubmitTaskFormResponseUseCase(repo).executeByTaskId(
        admin,
        'tsk-other-company',
        { answers: { ok: true } },
      ),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      new UploadProjectEvidenceUseCase(repo).executeForTask(
        admin,
        'tsk-other-company',
        {
          title: 'Cross tenant',
          fileName: 'c.webp',
          mimeType: 'image/webp',
          sizeBytes: 1000,
        },
      ),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      new DeleteProjectTaskUseCase(repo).executeByTaskId(
        admin,
        'tsk-other-company',
      ),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);
  });

  it('enforces @Roles metadata via RolesGuard on ProjectsController and TasksController handlers', () => {
    const guard = new RolesGuard(new Reflector());

    // Admin-only project & member handlers -> 403 for TECH and SUPERVISOR
    const adminOnlyHandlers: readonly [
      new (...args: never[]) => unknown,
      string,
    ][] = [
      [ProjectsController, 'createProject'],
      [ProjectsController, 'replaceProject'],
      [ProjectsController, 'updateProject'],
      [ProjectsController, 'updateProjectSettings'],
      [ProjectsController, 'deleteProject'],
      [ProjectsController, 'approveMember'],
      [ProjectsController, 'rejectMember'],
      [ProjectsController, 'updateMemberRole'],
      [ProjectsController, 'updateMemberActiveStatus'],
      [ProjectsController, 'removeMember'],
    ];

    for (const [controller, handler] of adminOnlyHandlers) {
      expect(
        guard.canActivate(
          createControllerGuardContext(controller, handler, 'ADMIN'),
        ),
      ).toBe(true);
      expect(() =>
        guard.canActivate(
          createControllerGuardContext(controller, handler, 'SUPERVISOR'),
        ),
      ).toThrow(ForbiddenException);
      expect(() =>
        guard.canActivate(
          createControllerGuardContext(controller, handler, 'TECH'),
        ),
      ).toThrow(ForbiddenException);
    }

    // Create/edit/delete task handlers -> allowed for ADMIN & SUPERVISOR, 403 for TECH
    const manageTaskHandlers: readonly [
      new (...args: never[]) => unknown,
      string,
    ][] = [
      [ProjectsController, 'createTask'],
      [ProjectsController, 'updateTask'],
      [ProjectsController, 'deleteTask'],
      [TasksController, 'createTask'],
      [TasksController, 'updateTask'],
      [TasksController, 'deleteTask'],
    ];

    for (const [controller, handler] of manageTaskHandlers) {
      expect(
        guard.canActivate(
          createControllerGuardContext(controller, handler, 'ADMIN'),
        ),
      ).toBe(true);
      expect(
        guard.canActivate(
          createControllerGuardContext(controller, handler, 'SUPERVISOR'),
        ),
      ).toBe(true);
      expect(() =>
        guard.canActivate(
          createControllerGuardContext(controller, handler, 'TECH'),
        ),
      ).toThrow(ForbiddenException);
    }

    // Task response & read handlers -> allowed for ADMIN, SUPERVISOR, TECH
    const respondHandlers: readonly [
      new (...args: never[]) => unknown,
      string,
    ][] = [
      [ProjectsController, 'listProjects'],
      [ProjectsController, 'getProjectDetail'],
      [ProjectsController, 'updateTaskStatus'],
      [ProjectsController, 'replaceTaskStatus'],
      [ProjectsController, 'submitTaskFormResponse'],
      [ProjectsController, 'uploadTaskEvidence'],
      [ProjectsController, 'uploadEvidence'],
      [TasksController, 'listTasks'],
      [TasksController, 'updateTaskStatus'],
      [TasksController, 'replaceTaskStatus'],
      [TasksController, 'submitFormResponse'],
      [TasksController, 'uploadEvidence'],
    ];

    for (const [controller, handler] of respondHandlers) {
      for (const role of ['ADMIN', 'SUPERVISOR', 'TECH'] as const) {
        expect(
          guard.canActivate(
            createControllerGuardContext(controller, handler, role),
          ),
        ).toBe(true);
      }
    }

    // Settings read & team location list -> ADMIN & SUPERVISOR allowed, TECH 403
    for (const handler of ['getProjectSettings', 'listTeamLocations']) {
      expect(guard.canActivate(createControllerGuardContext(ProjectsController, handler, 'ADMIN'))).toBe(true);
      expect(guard.canActivate(createControllerGuardContext(ProjectsController, handler, 'SUPERVISOR'))).toBe(true);
      expect(() => guard.canActivate(createControllerGuardContext(ProjectsController, handler, 'TECH'))).toThrow(ForbiddenException);
    }

    // Own location report -> TECH & SUPERVISOR allowed, ADMIN 403
    expect(guard.canActivate(createControllerGuardContext(ProjectsController, 'reportOwnLocation', 'TECH'))).toBe(true);
    expect(guard.canActivate(createControllerGuardContext(ProjectsController, 'reportOwnLocation', 'SUPERVISOR'))).toBe(true);
    expect(() => guard.canActivate(createControllerGuardContext(ProjectsController, 'reportOwnLocation', 'ADMIN'))).toThrow(ForbiddenException);
  });

  it('blocks PENDING/REJECTED users from listing or accessing projects, and restricts member approve/reject/remove strictly to ADMIN', async () => {
    const { assignedProject, unassignedProject } = buildFixtureProjects();
    const pendingTech: ProjectActor = {
      userId: 'tech-pending',
      tenantId: 'company-1',
      role: 'TECH',
      email: 'pending@company1.com',
    };
    const pendingSup: ProjectActor = {
      userId: 'sup-pending',
      tenantId: 'company-1',
      role: 'SUPERVISOR',
      email: 'sup-pending@company1.com',
    };

    const projectWithPending: ProjectRecord = {
      ...assignedProject,
      pendingMembers: [
        {
          userId: 'tech-pending',
          fullName: 'Técnico Pendiente',
          email: 'pending@company1.com',
          phone: '+573001110000',
          role: 'TECH',
          status: 'PENDING',
          requestedAt: '2026-12-26T15:00:00.000Z',
        },
      ],
    };

    const repo = createInMemoryRepo([projectWithPending, unassignedProject]);
    const listProjects = new ListProjectsUseCase(repo);
    const getDetail = new GetProjectDetailUseCase(repo);

    // PENDING TECH and SUPERVISOR see no projects and receive 403 on direct access
    expect(await listProjects.execute(pendingTech)).toEqual([]);
    expect(await listProjects.execute(pendingSup)).toEqual([]);
    await expect(
      getDetail.execute(pendingTech, 'prj-assigned'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(
      getDetail.execute(pendingSup, 'prj-assigned'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(
      new CreateProjectTaskUseCase(repo).execute(pendingSup, 'prj-assigned', {
        title: 'Tarea no aprobada',
      }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(
      new ListTasksUseCase(repo).execute(pendingSup, 'prj-assigned'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    // ADMIN sees pendingMembers; SUPERVISOR & TECH receive []
    const adminDetail = await getDetail.execute(admin, 'prj-assigned');
    expect(adminDetail.pendingMembers).toHaveLength(1);
    expect(adminDetail.permissions.canManageMembers).toBe(true);
    const supDetail = await getDetail.execute(supervisor, 'prj-assigned');
    expect(supDetail.pendingMembers).toEqual([]);
    expect(supDetail.permissions.canManageMembers).toBe(false);

    // Stateful Prisma mock proving:
    // (a) only ADMIN can remove TECH or SUPERVISOR,
    // (b) User record remains intact in DB,
    // (c) revoked user loses project visibility and gets 403.
    const usersTable = new Map<
      string,
      { id: string; fullName: string; email: string; phone: string; role: UserRole; isActive: boolean }
    >([
      ['admin-1', { id: 'admin-1', fullName: 'Admin Uno', email: 'admin@company1.com', phone: '1', role: 'ADMIN', isActive: true }],
      ['sup-1', { id: 'sup-1', fullName: 'Sup Uno', email: 'sup@company1.com', phone: '2', role: 'SUPERVISOR', isActive: true }],
      ['tech-1', { id: 'tech-1', fullName: 'Tech Uno', email: 'tech1@company1.com', phone: '3', role: 'TECH', isActive: true }],
      ['tech-pending', { id: 'tech-pending', fullName: 'Tech Pend', email: 'pending@company1.com', phone: '4', role: 'TECH', isActive: true }],
    ]);
    const memberships = new Map<string, { projectId: string; userId: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; assignedAt: Date }>([
      ['prj-assigned:admin-1', { projectId: 'prj-assigned', userId: 'admin-1', status: 'APPROVED', assignedAt: new Date() }],
      ['prj-assigned:sup-1', { projectId: 'prj-assigned', userId: 'sup-1', status: 'APPROVED', assignedAt: new Date() }],
      ['prj-assigned:tech-1', { projectId: 'prj-assigned', userId: 'tech-1', status: 'APPROVED', assignedAt: new Date() }],
      ['prj-assigned:tech-pending', { projectId: 'prj-assigned', userId: 'tech-pending', status: 'PENDING', assignedAt: new Date() }],
    ]);
    const projectRow = {
      id: 'prj-assigned',
      tenantId: 'company-1',
      code: 'PRJ-A01',
      name: 'Torre Norte',
      clientName: 'Cliente A',
      description: 'CCTV',
      status: 'ACTIVE',
      progressPercent: 0,
      lastActaCode: null,
      qrInviteCode: 'FTQRA01',
      invitePlateCode: '123456',
      address: '',
      city: 'Bogotá',
      country: 'Colombia',
      latitude: null,
      longitude: null,
      referenceNotes: '',
      createdAt: new Date('2026-12-26T15:00:00.000Z'),
      updatedAt: new Date('2026-12-26T15:00:00.000Z'),
    };
    const buildMembersInclude = () =>
      Array.from(memberships.values())
        .filter((m) => m.projectId === 'prj-assigned')
        .map((m) => ({ ...m, user: usersTable.get(m.userId)! }));

    const userDeleteSpy = vi.fn();
    const prismaMock = {
      tenant: { findUnique: vi.fn(async () => ({ name: 'Redes Norte S.A.S.', subscription: null })) },
      user: {
        findMany: vi.fn(async () => Array.from(usersTable.values())),
        delete: userDeleteSpy,
        deleteMany: userDeleteSpy,
      },
      project: {
        findMany: vi.fn(async () => [{ ...projectRow, members: buildMembersInclude() }]),
        findFirst: vi.fn(async ({ where }: { where: { tenantId?: unknown } }) => {
          if (where.tenantId === 'company-1') {
            return { ...projectRow, members: buildMembersInclude() };
          }
          return null;
        }),
      },
      projectMember: {
        findUnique: vi.fn(async ({ where }: { where: { projectId_userId: { projectId: string; userId: string } } }) => {
          const key = `${where.projectId_userId.projectId}:${where.projectId_userId.userId}`;
          const m = memberships.get(key);
          return m ? { ...m, user: usersTable.get(m.userId)! } : null;
        }),
        update: vi.fn(async ({ where, data }: { where: { projectId_userId: { projectId: string; userId: string } }; data: { status: 'APPROVED' | 'REJECTED' } }) => {
          const key = `${where.projectId_userId.projectId}:${where.projectId_userId.userId}`;
          const current = memberships.get(key)!;
          memberships.set(key, { ...current, status: data.status });
          return memberships.get(key);
        }),
        deleteMany: vi.fn(async ({ where }: { where: { projectId: string; userId: string } }) => {
          const key = `${where.projectId}:${where.userId}`;
          const existed = memberships.delete(key);
          return { count: existed ? 1 : 0 };
        }),
      },
    } as unknown as PrismaService;

    const prismaRepo = new PrismaProjectsRepository(prismaMock);
    const manageMembers = new ManageProjectMembersUseCase(prismaRepo);
    const prismaList = new ListProjectsUseCase(prismaRepo);
    const prismaDetail = new GetProjectDetailUseCase(prismaRepo);

    // SUPERVISOR and TECH cannot approve, reject, or remove members
    for (const restricted of [supervisor, tech]) {
      await expect(
        manageMembers.approveMember(restricted, 'prj-assigned', 'tech-pending'),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);
      await expect(
        manageMembers.rejectMember(restricted, 'prj-assigned', 'tech-pending'),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);
      await expect(
        manageMembers.removeMember(restricted, 'prj-assigned', 'tech-1'),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);
    }

    // ADMIN approves tech-pending -> now visible in projects list and detail
    expect(await prismaList.execute(pendingTech)).toEqual([]);
    await expect(prismaDetail.execute(pendingTech, 'prj-assigned')).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(
      manageMembers.approveMember(admin, 'prj-assigned', 'tech-pending'),
    ).resolves.toMatchObject({ status: 'APPROVED', userId: 'tech-pending' });
    expect((await prismaList.execute(pendingTech)).map((p) => p.id)).toEqual(['prj-assigned']);

    // ADMIN cannot remove an ADMIN
    await expect(
      manageMembers.removeMember(admin, 'prj-assigned', 'admin-1'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    // ADMIN removes TECH and SUPERVISOR
    await expect(
      manageMembers.removeMember(admin, 'prj-assigned', 'tech-1'),
    ).resolves.toEqual({ removed: true, projectId: 'prj-assigned', userId: 'tech-1' });
    await expect(
      manageMembers.removeMember(admin, 'prj-assigned', 'sup-1'),
    ).resolves.toEqual({ removed: true, projectId: 'prj-assigned', userId: 'sup-1' });

    // (b) User accounts STILL exist in DB (user delete never called)
    expect(userDeleteSpy).not.toHaveBeenCalled();
    expect(usersTable.has('tech-1')).toBe(true);
    expect(usersTable.has('sup-1')).toBe(true);

    // (c) Removed users no longer see project and get 403 on direct access
    expect(await prismaList.execute(tech)).toEqual([]);
    expect(await prismaList.execute(supervisor)).toEqual([]);
    await expect(prismaDetail.execute(tech, 'prj-assigned')).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(prismaDetail.execute(supervisor, 'prj-assigned')).rejects.toBeInstanceOf(ProjectForbiddenError);
  });

  it('allows only ADMIN to switch member role TECH <-> SUPERVISOR, enforces plan limits, and rejects ADMIN assignment', async () => {
    const usersTable = new Map<
      string,
      { id: string; fullName: string; email: string; phone: string; role: UserRole; isActive: boolean }
    >([
      ['admin-1', { id: 'admin-1', fullName: 'Admin Uno', email: 'admin@company1.com', phone: '1', role: 'ADMIN', isActive: true }],
      ['tech-1', { id: 'tech-1', fullName: 'Tech Uno', email: 'tech1@company1.com', phone: '3', role: 'TECH', isActive: true }],
      ['sup-1', { id: 'sup-1', fullName: 'Sup Uno', email: 'sup1@company1.com', phone: '2', role: 'SUPERVISOR', isActive: true }],
    ]);
    const memberships = new Map<string, { projectId: string; userId: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; assignedAt: Date }>([
      ['prj-assigned:admin-1', { projectId: 'prj-assigned', userId: 'admin-1', status: 'APPROVED', assignedAt: new Date() }],
      ['prj-assigned:tech-1', { projectId: 'prj-assigned', userId: 'tech-1', status: 'APPROVED', assignedAt: new Date() }],
      ['prj-assigned:sup-1', { projectId: 'prj-assigned', userId: 'sup-1', status: 'APPROVED', assignedAt: new Date() }],
    ]);
    const projectRow = {
      id: 'prj-assigned',
      tenantId: 'company-1',
      code: 'PRJ-A01',
      name: 'Torre Norte',
      clientName: 'Cliente A',
      description: 'CCTV',
      status: 'ACTIVE',
      progressPercent: 0,
      lastActaCode: null,
      qrInviteCode: 'FTQRA01',
      invitePlateCode: '123456',
      address: '',
      city: 'Bogotá',
      country: 'Colombia',
      latitude: null,
      longitude: null,
      referenceNotes: '',
      createdAt: new Date('2026-12-26T15:00:00.000Z'),
      updatedAt: new Date('2026-12-26T15:00:00.000Z'),
    };
    const buildMembersInclude = () =>
      Array.from(memberships.values()).map((m) => ({
        ...m,
        user: usersTable.get(m.userId)!,
      }));

    const prismaMock = {
      tenant: { findUnique: vi.fn(async () => ({ name: 'Redes Norte S.A.S.', subscription: null })) },
      user: {
        findMany: vi.fn(async () => Array.from(usersTable.values())),
        updateMany: vi.fn(async ({ where, data }: { where: { id: string; tenantId: string }; data: { role: UserRole } }) => {
          const user = usersTable.get(where.id);
          if (!user || where.tenantId !== 'company-1') return { count: 0 };
          usersTable.set(where.id, { ...user, role: data.role });
          return { count: 1 };
        }),
      },
      project: {
        findMany: vi.fn(async () => [{ ...projectRow, members: buildMembersInclude() }]),
        findFirst: vi.fn(async ({ where }: { where: { tenantId?: unknown } }) =>
          where.tenantId === 'company-1' ? { ...projectRow, members: buildMembersInclude() } : null,
        ),
      },
      projectMember: {
        findUnique: vi.fn(async ({ where }: { where: { projectId_userId: { projectId: string; userId: string } } }) => {
          const m = memberships.get(`${where.projectId_userId.projectId}:${where.projectId_userId.userId}`);
          return m ? { ...m, user: usersTable.get(m.userId)! } : null;
        }),
      },
    } as unknown as PrismaService;

    const prismaRepo = new PrismaProjectsRepository(prismaMock);
    const limitChecker = vi.fn(async (_tenantId: string, role: 'TECH' | 'SUPERVISOR') => {
      if (role === 'SUPERVISOR') {
        const activeSupervisors = Array.from(usersTable.values()).filter((u) => u.role === 'SUPERVISOR').length;
        if (activeSupervisors >= 2) {
          throw new ForbiddenException({
            code: 'PLAN_LIMIT_REACHED',
            limit: 'maxSupervisors',
            message: 'Has alcanzado el límite máximo de supervisores incluidos en tu plan actual.',
          });
        }
      }
    });
    const manageMembers = new ManageProjectMembersUseCase(prismaRepo, limitChecker);

    // (d) Reject assigning ADMIN via DTO validation
    const invalidDto = plainToInstance(UpdateProjectMemberRoleRequestDto, { role: 'ADMIN' });
    const dtoErrors = await validate(invalidDto);
    expect(dtoErrors.length).toBeGreaterThan(0);

    // Valid DTO alias normalization ("Técnico" -> "TECH")
    const validAliasDto = plainToInstance(UpdateProjectMemberRoleRequestDto, { role: 'Técnico' });
    expect(await validate(validAliasDto)).toHaveLength(0);
    expect(validAliasDto.toApplicationDto().role).toBe('TECH');

    // (b) SUPERVISOR and TECH receive 403
    for (const restricted of [supervisor, tech]) {
      await expect(
        manageMembers.updateMemberRole(restricted, 'prj-assigned', 'tech-1', 'SUPERVISOR'),
      ).rejects.toBeInstanceOf(ProjectForbiddenError);
    }

    // (d) Use case rejects assigning ADMIN or modifying an ADMIN's role
    await expect(
      manageMembers.updateMemberRole(admin, 'prj-assigned', 'tech-1', 'ADMIN'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(
      manageMembers.updateMemberRole(admin, 'prj-assigned', 'admin-1', 'TECH'),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    // (a) ADMIN promotes TECH -> SUPERVISOR (now 2 supervisors -> hits limit of 2)
    await expect(
      manageMembers.updateMemberRole(admin, 'prj-assigned', 'tech-1', 'SUPERVISOR'),
    ).resolves.toEqual({
      projectId: 'prj-assigned',
      userId: 'tech-1',
      previousRole: 'TECH',
      role: 'SUPERVISOR',
      changed: true,
    });
    expect(usersTable.get('tech-1')?.role).toBe('SUPERVISOR');

    // Idempotent when already holding the target role (does not trigger limit checker)
    limitChecker.mockClear();
    await expect(
      manageMembers.updateMemberRole(admin, 'prj-assigned', 'tech-1', 'SUPERVISOR'),
    ).resolves.toEqual({
      projectId: 'prj-assigned',
      userId: 'tech-1',
      previousRole: 'SUPERVISOR',
      role: 'SUPERVISOR',
      changed: false,
    });
    expect(limitChecker).not.toHaveBeenCalled();

    // Demote back to TECH, then add another supervisor to saturate limit
    await expect(
      manageMembers.updateMemberRole(admin, 'prj-assigned', 'tech-1', 'TECH'),
    ).resolves.toMatchObject({ previousRole: 'SUPERVISOR', role: 'TECH', changed: true });
    expect(usersTable.get('tech-1')?.role).toBe('TECH');

    // (c) Block promotion when plan maxSupervisors limit is reached for that project
    usersTable.set('sup-2', { id: 'sup-2', fullName: 'Sup Dos', email: 'sup2@company1.com', phone: '5', role: 'SUPERVISOR', isActive: true });
    await expect(
      manageMembers.updateMemberRole(admin, 'prj-assigned', 'tech-1', 'SUPERVISOR'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({ code: 'PLAN_LIMIT_REACHED', limit: 'maxSupervisors' }),
    });
    expect(usersTable.get('tech-1')?.role).toBe('TECH');

    // (e) Per-project quota isolation: Project A full does NOT block approving or promoting in Project B
    const projectLimitChecker = vi.fn(async (_tenantId: string, role: 'TECH' | 'SUPERVISOR', projectId: string) => {
      if (projectId === 'prj-a' && role === 'SUPERVISOR') {
        throw new ForbiddenException({
          code: 'PLAN_LIMIT_REACHED',
          limit: 'maxSupervisors',
          message: 'Has alcanzado el límite máximo de supervisores aprobados en este proyecto.',
        });
      }
      if (projectId === 'prj-a' && role === 'TECH') {
        throw new ForbiddenException({
          code: 'PLAN_LIMIT_REACHED',
          limit: 'maxTechnicians',
          message: 'Has alcanzado el límite máximo de técnicos aprobados en este proyecto.',
        });
      }
    });
    const scopedMembersRepo: ProjectsRepositoryPort = {
      ...createInMemoryRepo([
        { ...buildFixtureProjects().assignedProject, id: 'prj-a' },
        { ...buildFixtureProjects().assignedProject, id: 'prj-b' },
      ]),
      findMemberInTenant: vi.fn(async (projectId: string, _tenantId: string, userId: string) => ({
        projectId,
        userId,
        fullName: 'Miembro Prueba',
        role: (userId === 'pending-tech' ? 'TECH' : 'TECH') as UserRole,
        status: (userId === 'pending-tech' ? 'PENDING' : 'APPROVED') as 'PENDING' | 'APPROVED',
      })),
      updateMemberStatusInTenant: vi.fn(async (projectId: string, _tenantId: string, userId: string, status: 'APPROVED' | 'REJECTED') => ({
        projectId,
        userId,
        status,
        role: 'TECH' as UserRole,
      })),
      updateMemberRoleInTenant: vi.fn(async (projectId: string, _tenantId: string, userId: string, role: 'TECH' | 'SUPERVISOR') => ({
        projectId,
        userId,
        role,
      })),
    };
    const scopedManageMembers = new ManageProjectMembersUseCase(scopedMembersRepo, projectLimitChecker);

    // Approve pending TECH: blocked in prj-a, allowed in prj-b
    await expect(
      scopedManageMembers.approveMember(admin, 'prj-a', 'pending-tech'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({ code: 'PLAN_LIMIT_REACHED', limit: 'maxTechnicians' }),
    });
    await expect(
      scopedManageMembers.approveMember(admin, 'prj-b', 'pending-tech'),
    ).resolves.toMatchObject({ projectId: 'prj-b', userId: 'pending-tech', status: 'APPROVED' });

    // Promote TECH -> SUPERVISOR: blocked in prj-a, allowed in prj-b
    await expect(
      scopedManageMembers.updateMemberRole(admin, 'prj-a', 'tech-1', 'SUPERVISOR'),
    ).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({ code: 'PLAN_LIMIT_REACHED', limit: 'maxSupervisors' }),
    });
    await expect(
      scopedManageMembers.updateMemberRole(admin, 'prj-b', 'tech-1', 'SUPERVISOR'),
    ).resolves.toMatchObject({ projectId: 'prj-b', userId: 'tech-1', role: 'SUPERVISOR', changed: true });
    expect(projectLimitChecker).toHaveBeenCalledWith('company-1', 'SUPERVISOR', 'prj-b');
  });

  it('toggles member active/inactive strictly per project without altering User.isActive or other projects', async () => {
    const usersTable = new Map<
      string,
      { id: string; fullName: string; email: string; phone: string; role: UserRole; isActive: boolean }
    >([
      ['admin-1', { id: 'admin-1', fullName: 'Admin Uno', email: 'admin@company1.com', phone: '1', role: 'ADMIN', isActive: true }],
      ['tech-1', { id: 'tech-1', fullName: 'Tech Uno', email: 'tech1@company1.com', phone: '3', role: 'TECH', isActive: true }],
      ['pending-1', { id: 'pending-1', fullName: 'Pend Uno', email: 'p1@company1.com', phone: '4', role: 'TECH', isActive: true }],
    ]);
    const memberships = new Map<
      string,
      { projectId: string; userId: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; isActive: boolean; assignedAt: Date }
    >([
      ['prj-a:admin-1', { projectId: 'prj-a', userId: 'admin-1', status: 'APPROVED', isActive: true, assignedAt: new Date() }],
      ['prj-a:tech-1', { projectId: 'prj-a', userId: 'tech-1', status: 'APPROVED', isActive: true, assignedAt: new Date() }],
      ['prj-a:pending-1', { projectId: 'prj-a', userId: 'pending-1', status: 'PENDING', isActive: true, assignedAt: new Date() }],
      ['prj-b:tech-1', { projectId: 'prj-b', userId: 'tech-1', status: 'APPROVED', isActive: true, assignedAt: new Date() }],
    ]);
    const projects = new Map([
      ['prj-a', { id: 'prj-a', tenantId: 'company-1', code: 'PRJ-A', name: 'Proyecto A', clientName: 'C1', description: '', status: 'ACTIVE', progressPercent: 0, lastActaCode: null, qrInviteCode: 'QRA', invitePlateCode: '111111', address: '', city: 'Bogotá', country: 'Colombia', latitude: null, longitude: null, referenceNotes: '', createdAt: new Date(), updatedAt: new Date() }],
      ['prj-b', { id: 'prj-b', tenantId: 'company-1', code: 'PRJ-B', name: 'Proyecto B', clientName: 'C2', description: '', status: 'ACTIVE', progressPercent: 0, lastActaCode: null, qrInviteCode: 'QRB', invitePlateCode: '222222', address: '', city: 'Bogotá', country: 'Colombia', latitude: null, longitude: null, referenceNotes: '', createdAt: new Date(), updatedAt: new Date() }],
    ]);
    const userUpdateMany = vi.fn();
    const buildProjectWithMembers = (projectId: string) => {
      const p = projects.get(projectId);
      if (!p) return null;
      const members = Array.from(memberships.values())
        .filter((m) => m.projectId === projectId)
        .map((m) => ({ ...m, user: usersTable.get(m.userId)! }));
      return { ...p, members };
    };

    const prismaMock = {
      tenant: { findUnique: vi.fn(async () => ({ name: 'Redes Norte S.A.S.', subscription: null })) },
      user: {
        findMany: vi.fn(async () => Array.from(usersTable.values())),
        findFirst: vi.fn(async ({ where }: { where: { id: string; tenantId: string; isActive?: boolean } }) => {
          const u = usersTable.get(where.id);
          if (!u || where.tenantId !== 'company-1') return null;
          if (where.isActive !== undefined && u.isActive !== where.isActive) return null;
          return u;
        }),
        updateMany: userUpdateMany,
      },
      project: {
        findFirst: vi.fn(async ({ where }: { where: { tenantId?: unknown; OR?: Array<{ id?: string; code?: string }> } }) => {
          if (where.tenantId !== 'company-1') return null;
          const targetId = where.OR?.[0]?.id ?? '';
          return buildProjectWithMembers(targetId);
        }),
      },
      projectMember: {
        findUnique: vi.fn(async ({ where }: { where: { projectId_userId: { projectId: string; userId: string } } }) => {
          const m = memberships.get(`${where.projectId_userId.projectId}:${where.projectId_userId.userId}`);
          return m ? { ...m, user: usersTable.get(m.userId)! } : null;
        }),
        update: vi.fn(async ({ where, data }: { where: { projectId_userId: { projectId: string; userId: string } }; data: { isActive: boolean } }) => {
          const key = `${where.projectId_userId.projectId}:${where.projectId_userId.userId}`;
          const m = memberships.get(key)!;
          memberships.set(key, { ...m, isActive: data.isActive });
          return memberships.get(key)!;
        }),
      },
    } as unknown as PrismaService;

    const repo = new PrismaProjectsRepository(prismaMock);
    const quotaChecker = vi.fn(async (_t: string, _r: 'TECH' | 'SUPERVISOR', projectId: string) => {
      if (projectId === 'prj-a') {
        throw new ForbiddenException({
          code: 'PLAN_LIMIT_REACHED',
          limit: 'maxTechnicians',
          message: 'Cupo lleno en Proyecto A.',
        });
      }
    });
    const useCase = new ManageProjectMembersUseCase(repo, quotaChecker);

    // DTO validation
    expect(await validate(plainToInstance(UpdateProjectMemberActiveRequestDto, { isActive: 'si' }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(UpdateProjectMemberActiveRequestDto, { isActive: false }))).toHaveLength(0);

    // RBAC: SUPERVISOR and TECH rejected
    await expect(useCase.setMemberActiveState(supervisor, 'prj-a', 'tech-1', false)).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(useCase.setMemberActiveState(tech, 'prj-a', 'tech-1', false)).rejects.toBeInstanceOf(ProjectForbiddenError);

    // Cannot deactivate ADMIN or PENDING member
    await expect(useCase.setMemberActiveState(admin, 'prj-a', 'admin-1', false)).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(useCase.setMemberActiveState(admin, 'prj-a', 'pending-1', false)).rejects.toBeInstanceOf(ProjectForbiddenError);

    // Deactivate tech-1 in prj-a ONLY
    await expect(useCase.setMemberActiveState(admin, 'prj-a', 'tech-1', false)).resolves.toEqual({
      projectId: 'prj-a',
      userId: 'tech-1',
      role: 'TECH',
      isActive: false,
      changed: true,
    });
    expect(userUpdateMany).not.toHaveBeenCalled();
    expect(usersTable.get('tech-1')?.isActive).toBe(true);
    expect(memberships.get('prj-a:tech-1')?.isActive).toBe(false);
    expect(memberships.get('prj-b:tech-1')?.isActive).toBe(true);

    // Project A excludes tech-1 from assignedMemberIds, assignableUsers, and findAssignableUserInProject
    const detailA = await repo.findByIdInTenant('prj-a', 'company-1');
    expect(detailA?.assignedMemberIds).not.toContain('tech-1');
    expect(detailA?.assignableUsers?.some((u) => u.userId === 'tech-1')).toBe(false);
    expect(detailA?.crewMembers.find((u) => u.userId === 'tech-1')?.isActive).toBe(false);
    expect(await repo.findAssignableUserInProject('prj-a', 'company-1', 'tech-1')).toBeNull();

    // Project B retains full access & assignability for tech-1
    const detailB = await repo.findByIdInTenant('prj-b', 'company-1');
    expect(detailB?.assignedMemberIds).toContain('tech-1');
    expect(detailB?.assignableUsers?.some((u) => u.userId === 'tech-1')).toBe(true);
    expect(await repo.findAssignableUserInProject('prj-b', 'company-1', 'tech-1')).toMatchObject({
      userId: 'tech-1',
      role: 'TECH',
    });

    // Reactivation enforces per-project quota in prj-a
    await expect(useCase.setMemberActiveState(admin, 'prj-a', 'tech-1', true)).rejects.toMatchObject({
      status: 403,
      response: expect.objectContaining({ code: 'PLAN_LIMIT_REACHED' }),
    });
    expect(memberships.get('prj-a:tech-1')?.isActive).toBe(false);
  });
});
