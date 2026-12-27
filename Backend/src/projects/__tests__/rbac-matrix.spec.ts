import { type ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@prisma/client';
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
import { ProjectsController } from '../presentation/controllers/projects.controller.js';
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
    assignedMemberIds: ['tech-1'],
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
    assignedMemberIds: ['tech-2'],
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
      planCode: 'BASIC',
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

    // SUPERVISOR cannot delete tasks
    await expect(
      new DeleteProjectTaskUseCase(repo).executeByTaskId(
        supervisor,
        'tsk-assigned',
      ),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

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

    // Admin-only project & task-delete handlers -> 403 for TECH and SUPERVISOR
    const adminOnlyHandlers: readonly [
      new (...args: never[]) => unknown,
      string,
    ][] = [
      [ProjectsController, 'createProject'],
      [ProjectsController, 'replaceProject'],
      [ProjectsController, 'updateProject'],
      [ProjectsController, 'updateProjectSettings'],
      [ProjectsController, 'deleteProject'],
      [ProjectsController, 'deleteTask'],
      [TasksController, 'deleteTask'],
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

    // Create task handlers -> allowed for ADMIN & SUPERVISOR, 403 for TECH
    const createTaskHandlers: readonly [
      new (...args: never[]) => unknown,
      string,
    ][] = [
      [ProjectsController, 'createTask'],
      [TasksController, 'createTask'],
    ];

    for (const [controller, handler] of createTaskHandlers) {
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
  });
});
