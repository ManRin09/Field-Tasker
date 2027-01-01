import { randomUUID } from 'node:crypto';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { CreateProjectTasksBulkUseCase } from '../application/use-cases/create-project-tasks-bulk.use-case.js';
import type {
  ProjectActor,
  ProjectRecord,
} from '../domain/entities/project.entity.js';
import {
  BulkTasksValidationError,
  ProjectForbiddenError,
} from '../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../domain/ports/projects.repository.port.js';
import { BulkCreateProjectTasksRequestDto } from '../presentation/dto/task-form-requests.dto.js';

function buildFixture() {
  const baseProject: ProjectRecord = {
    id: 'prj-1',
    tenantId: 't-1',
    code: 'PRJ-01',
    name: 'Torre Central',
    clientName: 'Cliente',
    description: '',
    status: 'ACTIVE',
    qrInviteCode: 'FTQR1',
    assignedMemberIds: ['sup-1', 'tech-1'],
    location: {
      address: '',
      city: 'Bogotá',
      country: 'Colombia',
      latitude: null,
      longitude: null,
      referenceNotes: '',
    },
    crewMembers: [],
    tasks: [],
    actas: [],
    evidences: [],
    activities: [],
    tenantContext: {
      tenantId: 't-1',
      companyName: 'FT',
      planCode: 'PRO',
      subscriptionStatus: 'ACTIVE',
    },
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  };

  const validAssignees = new Set(['adm-1', 'sup-1', 'tech-1']);
  const existingClientIds = new Set<string>(['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']);

  const createTasksBulkInTenant = vi.fn(async (projectId, _tenantId, inputs) =>
    inputs.map((input: { title: string; assignedToUserId: string | null; clientGeneratedId?: string | null }, i: number) => ({
      id: `tsk-bulk-${i + 1}`,
      projectId,
      clientGeneratedId: input.clientGeneratedId ?? null,
      title: input.title,
      description: '',
      status: 'PENDING' as const,
      priority: 'MEDIUM' as const,
      assignedToUserId: input.assignedToUserId,
      assignedToName: input.assignedToUserId ? `User ${input.assignedToUserId}` : null,
      fields: [],
      updatedAt: '2027-01-01T00:00:00.000Z',
    })),
  );

  const repo: ProjectsRepositoryPort = {
    listByTenant: vi.fn(async () => [baseProject]),
    findByIdInTenant: vi.fn(async (id, tid) =>
      id === 'prj-1' && tid === 't-1' ? baseProject : null,
    ),
    existsOutsideTenant: vi.fn(async (id, tid) => id === 'prj-other' && tid === 't-1'),
    createInTenant: vi.fn(),
    updateInTenant: vi.fn(),
    deleteInTenant: vi.fn(),
    createTaskInTenant: vi.fn(),
    updateTaskStatusInTenant: vi.fn(),
    addEvidenceInTenant: vi.fn(),
    rotateQrInviteCodeInTenant: vi.fn(),
    findAssignableUserInProject: vi.fn(async (_p, _t, uid) =>
      validAssignees.has(uid)
        ? { userId: uid, fullName: uid, email: `${uid}@t1.co`, role: 'TECH' as const }
        : null,
    ),
    findExistingTaskClientGeneratedIdsInTenant: vi.fn(async (_t, ids) => {
      const matched = new Set<string>();
      for (const id of ids) {
        if (existingClientIds.has(id)) matched.add(id);
      }
      return matched;
    }),
    createTasksBulkInTenant,
  };

  return { repo, createTasksBulkInTenant };
}

describe('CreateProjectTasksBulkUseCase & DTO', () => {
  const admin: ProjectActor = { userId: 'adm-1', tenantId: 't-1', role: 'ADMIN', email: 'a@t1.co' };
  const supervisor: ProjectActor = { userId: 'sup-1', tenantId: 't-1', role: 'SUPERVISOR', email: 's@t1.co' };
  const unapprovedSup: ProjectActor = { userId: 'sup-pending', tenantId: 't-1', role: 'SUPERVISOR', email: 'sp@t1.co' };
  const tech: ProjectActor = { userId: 'tech-1', tenantId: 't-1', role: 'TECH', email: 't@t1.co' };

  it('creates a batch atomically with free assignment (ADMIN, SUPERVISOR, TECH) and clientGeneratedId', async () => {
    const { repo, createTasksBulkInTenant } = buildFixture();
    const useCase = new CreateProjectTasksBulkUseCase(repo);

    const cid1 = randomUUID();
    const cid2 = randomUUID();
    const cid3 = randomUUID();

    const result = await useCase.execute(supervisor, 'prj-1', {
      tasks: [
        {
          title: 'Revisar rack principal',
          assignedToUserId: 'adm-1',
          priority: 'HIGH',
          dueDate: '2027-02-10',
          clientGeneratedId: cid1,
          fields: [{ label: 'Fecha visita', type: 'DATE', required: true, config: { dateMode: 'auto' } }],
        },
        {
          title: 'Validar energía',
          assignedToUserId: 'sup-1',
          priority: 'URGENT',
          clientGeneratedId: cid2,
          fields: [{ label: 'Estado', type: 'SINGLE_SELECT', required: true, config: { options: ['OK', 'Falla'] } }],
        },
        {
          title: 'Subir soporte fotográfico',
          assignedToUserId: 'tech-1',
          clientGeneratedId: cid3,
          fields: [{ label: 'Foto tablero', type: 'PHOTO', required: true }],
        },
      ],
    });

    expect(createTasksBulkInTenant).toHaveBeenCalledTimes(1);
    expect(result.total).toBe(3);
    expect(result.createdCount).toBe(3);
    expect(result.errorCount).toBe(0);
    expect(result.results.every((r) => r.status === 'created')).toBe(true);
    expect(result.results[0].clientGeneratedId).toBe(cid1);
  });

  it('forbids TECH, unapproved SUPERVISOR, and cross-tenant project access', async () => {
    const { repo, createTasksBulkInTenant } = buildFixture();
    const useCase = new CreateProjectTasksBulkUseCase(repo);

    await expect(
      useCase.execute(tech, 'prj-1', { tasks: [{ title: 'No' }] }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      useCase.execute(unapprovedSup, 'prj-1', { tasks: [{ title: 'No' }] }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(
      useCase.execute(admin, 'prj-other', { tasks: [{ title: 'Cross' }] }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    expect(createTasksBulkInTenant).not.toHaveBeenCalled();
  });

  it('aborts entire batch atomically when skipInvalidRows is false and reports per-row errors', async () => {
    const { repo, createTasksBulkInTenant } = buildFixture();
    const useCase = new CreateProjectTasksBulkUseCase(repo);
    const dupId = randomUUID();

    let caught: unknown;
    try {
      await useCase.execute(admin, 'prj-1', {
        skipInvalidRows: false,
        tasks: [
          { title: 'Válida 1', assignedToUserId: 'tech-1', clientGeneratedId: dupId },
          { title: 'Duplicada en lote', assignedToUserId: 'tech-1', clientGeneratedId: dupId },
          { title: 'Ya existe en BD', assignedToUserId: 'tech-1', clientGeneratedId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
          { title: 'Usuario inválido', assignedToUserId: 'ghost-user' },
          {
            title: 'Select sin opciones',
            assignedToUserId: 'tech-1',
            fields: [{ label: 'Estado', type: 'SINGLE_SELECT', config: { options: ['Solo una'] } }],
          },
        ],
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(BulkTasksValidationError);
    const bulkErr = caught as BulkTasksValidationError;
    expect(bulkErr.total).toBe(5);
    expect(bulkErr.results.map((r) => r.index)).toEqual([1, 2, 3, 4]);
    expect(createTasksBulkInTenant).not.toHaveBeenCalled();
  });

  it('persists only valid rows in a single transaction when skipInvalidRows is true', async () => {
    const { repo, createTasksBulkInTenant } = buildFixture();
    const useCase = new CreateProjectTasksBulkUseCase(repo);

    const response = await useCase.execute(admin, 'prj-1', {
      skipInvalidRows: true,
      tasks: [
        { title: 'Válida A', assignedToUserId: 'tech-1' },
        { title: 'Inválida usuario', assignedToUserId: 'no-existe' },
        { title: 'Válida B', assignedToUserId: 'adm-1' },
      ],
    });

    expect(createTasksBulkInTenant).toHaveBeenCalledTimes(1);
    expect(response.total).toBe(3);
    expect(response.createdCount).toBe(2);
    expect(response.errorCount).toBe(1);
    expect(response.results.map((r) => r.status)).toEqual([
      'created',
      'error',
      'created',
    ]);
    expect(response.results[1].index).toBe(1);
    expect(response.results[1].reason).toContain('no-existe');
  });

  it('validates BulkCreateProjectTasksRequestDto with global ValidationPipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });

    await expect(
      pipe.transform(
        { tasks: [] },
        { type: 'body', metatype: BulkCreateProjectTasksRequestDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      pipe.transform(
        {
          tasks: [
            {
              title: 'Con tipo malo',
              fields: [{ label: 'X', type: 'INVALID_TYPE' }],
            },
          ],
        },
        { type: 'body', metatype: BulkCreateProjectTasksRequestDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const valid = (await pipe.transform(
      {
        skipInvalidRows: true,
        tasks: [
          {
            title: '  Tarea 1  ',
            priority: 'high',
            assignedToUserId: 'tech-1',
            fields: [{ label: 'Foto', type: 'photo', required: true }],
          },
        ],
      },
      { type: 'body', metatype: BulkCreateProjectTasksRequestDto },
    )) as BulkCreateProjectTasksRequestDto;

    expect(valid.skipInvalidRows).toBe(true);
    expect(valid.tasks[0].title).toBe('Tarea 1');
    expect(valid.tasks[0].priority).toBe('HIGH');
    expect(valid.tasks[0].fields?.[0].type).toBe('PHOTO');
  });
});
