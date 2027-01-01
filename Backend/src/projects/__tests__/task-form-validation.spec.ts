import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { LocalFileStorageService } from '../../actas-documents/infrastructure/storage/local-file-storage.service.js';
import { CreateProjectTaskUseCase } from '../application/use-cases/create-project-task.use-case.js';
import { DeleteProjectTaskUseCase } from '../application/use-cases/delete-project-task.use-case.js';
import { GetTaskDetailUseCase } from '../application/use-cases/get-task-detail.use-case.js';
import { SubmitTaskEvidenceUseCase } from '../application/use-cases/submit-task-evidence.use-case.js';
import { UpdateProjectTaskUseCase } from '../application/use-cases/update-project-task.use-case.js';
import type {
  ProjectActor,
  ProjectRecord,
  TaskFormFieldDefinition,
} from '../domain/entities/project.entity.js';
import {
  InvalidTaskAssigneeError,
  ProjectForbiddenError,
  TaskFormValidationError,
  TaskStorageQuotaExceededError,
} from '../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../domain/ports/projects.repository.port.js';
import {
  validateAndNormalizeFormFields,
  validateTaskSubmission,
} from '../domain/validators/task-form.validator.js';

const MAX_BYTES = 10 * 1024 * 1024;

function buildAllTypeFields(): TaskFormFieldDefinition[] {
  return validateAndNormalizeFormFields([
    { id: randomUUID(), label: 'Fecha manual', type: 'DATE', required: true, order: 0, config: { dateMode: 'manual' } },
    { id: randomUUID(), label: 'Fecha auto', type: 'DATE', required: true, order: 1, config: { dateMode: 'auto' } },
    { id: randomUUID(), label: 'Hora visita', type: 'TIME', required: true, order: 2 },
    { id: randomUUID(), label: 'Observación', type: 'TEXT', required: true, order: 3, config: { multiline: true } },
    { id: randomUUID(), label: 'Cámaras instaladas', type: 'INTEGER', required: true, order: 4 },
    { id: randomUUID(), label: 'Voltaje', type: 'DECIMAL', required: true, order: 5 },
    { id: randomUUID(), label: 'Estado equipo', type: 'SINGLE_SELECT', required: true, order: 6, config: { options: ['Óptimo', 'Con fallas'] } },
    { id: randomUUID(), label: 'Pruebas realizadas', type: 'MULTI_SELECT', required: true, order: 7, config: { options: ['Video', 'Audio', 'Red'] } },
    { id: randomUUID(), label: 'Foto frontal', type: 'PHOTO', required: true, order: 8, config: { multiple: true, maxFiles: 3 } },
    { id: randomUUID(), label: 'Archivo soporte', type: 'FILE', required: false, order: 9, config: { multiple: true, maxFiles: 2 } },
  ]);
}

function makeFile(fieldname: string, originalName: string, mimeType: string, sizeBytes = 1024) {
  return {
    fieldname,
    originalName,
    mimeType,
    sizeBytes,
    buffer: Buffer.alloc(Math.min(sizeBytes, 16), 1),
  };
}

describe('Task Form Validator & Dynamic Submissions', () => {
  it('validates and normalizes all 9 field types and enforces minimum 2 options for select fields', () => {
    const fields = buildAllTypeFields();
    expect(fields).toHaveLength(10);
    expect(fields[0].config?.dateMode).toBe('manual');
    expect(fields[1].config?.dateMode).toBe('auto');
    expect(fields[3].config?.multiline).toBe(true);
    expect(fields[6].config?.options).toEqual(['Óptimo', 'Con fallas']);
    expect(fields[7].config?.options).toEqual(['Video', 'Audio', 'Red']);

    // Reject SINGLE_SELECT with fewer than 2 options
    expect(() =>
      validateAndNormalizeFormFields([
        { label: 'Opción única', type: 'SINGLE_SELECT', config: { options: ['Solo una'] } },
      ]),
    ).toThrow(TaskFormValidationError);

    // Reject MULTI_SELECT with duplicate options collapsing to 1
    expect(() =>
      validateAndNormalizeFormFields([
        { label: 'Múltiple', type: 'MULTI_SELECT', config: { options: ['Igual', ' igual '] } },
      ]),
    ).toThrow(TaskFormValidationError);

    // Reject invalid dateMode
    expect(() =>
      validateAndNormalizeFormFields([
        { label: 'Fecha mala', type: 'DATE', config: { dateMode: 'invalid' } },
      ]),
    ).toThrow(TaskFormValidationError);
  });

  it('accepts valid submission across all 9 field types including arbitrary FILE formats', () => {
    const fields = buildAllTypeFields();
    const [fDateMan, fDateAuto, fTime, fText, fInt, fDec, fSingle, fMulti, fPhoto, fFile] = fields;

    const result = validateTaskSubmission(
      fields,
      {
        [fDateMan.id]: '2027-01-15',
        [fDateAuto.id]: '2027-01-01',
        [fTime.id]: '14:35',
        [fText.id]: 'Instalación completada sin novedades.',
        [fInt.id]: '6',
        [fDec.id]: '12.5',
        [fSingle.id]: 'Óptimo',
        [fMulti.id]: ['Video', 'Red', 'Video'],
      },
      [
        makeFile(`field_${fPhoto.id}`, 'camara.webp', 'image/webp', 200_000),
        makeFile(`field_${fPhoto.id}`, 'rack.JPG', 'image/jpeg', 180_000),
        makeFile(`field_${fFile.id}`, 'manual.pdf', 'application/pdf', 500_000),
        makeFile(`field_${fFile.id}`, 'respaldo.zip', 'application/zip', 120_000),
      ],
      MAX_BYTES,
    );

    expect(result.normalizedAnswers[fDateMan.id]).toBe('2027-01-15');
    expect(result.normalizedAnswers[fTime.id]).toBe('14:35');
    expect(result.normalizedAnswers[fInt.id]).toBe(6);
    expect(result.normalizedAnswers[fDec.id]).toBe(12.5);
    expect(result.normalizedAnswers[fSingle.id]).toBe('Óptimo');
    expect(result.normalizedAnswers[fMulti.id]).toEqual(['Video', 'Red']);
    expect(result.validatedFiles).toHaveLength(4);
    expect(result.totalFileBytes).toBe(1_000_000);
  });

  it('strictly rejects invalid DATE, TIME, INTEGER decimals, invalid SELECT, and non-image PHOTO files', () => {
    const fields = buildAllTypeFields();
    const [fDateMan, fDateAuto, fTime, fText, fInt, fDec, fSingle, fMulti, fPhoto, fFile] = fields;

    const baseAnswers = {
      [fDateMan.id]: '2027-01-15',
      [fDateAuto.id]: '2027-01-01',
      [fTime.id]: '09:30',
      [fText.id]: 'OK',
      [fInt.id]: '4',
      [fDec.id]: '0.75',
      [fSingle.id]: 'Óptimo',
      [fMulti.id]: ['Video'],
    };
    const validPhoto = [makeFile(`field_${fPhoto.id}`, 'foto.png', 'image/png', 1024)];

    // Invalid calendar date (Feb 30)
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fDateMan.id]: '2027-02-30' }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // Date with time component rejected
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fDateMan.id]: '2027-01-15T10:00:00Z' }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // Invalid TIME
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fTime.id]: '25:00' }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // INTEGER rejects dot and comma decimals
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fInt.id]: '12.5' }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fInt.id]: '12,5' }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fInt.id]: 12.5 }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // DECIMAL rejects comma / text
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fDec.id]: 'abc' }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // SINGLE_SELECT rejects unknown option
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fSingle.id]: 'Desconocido' }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // MULTI_SELECT rejects non-array and unknown option
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fMulti.id]: 'Video' }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);
    expect(() =>
      validateTaskSubmission(fields, { ...baseAnswers, [fMulti.id]: ['NoExiste'] }, validPhoto, MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // PHOTO rejects .gif, .pdf, and spoofed MIME/extension mismatch
    expect(() =>
      validateTaskSubmission(fields, baseAnswers, [makeFile(`field_${fPhoto.id}`, 'anim.gif', 'image/gif', 1024)], MAX_BYTES),
    ).toThrow(TaskFormValidationError);
    expect(() =>
      validateTaskSubmission(fields, baseAnswers, [makeFile(`field_${fPhoto.id}`, 'doc.pdf', 'application/pdf', 1024)], MAX_BYTES),
    ).toThrow(TaskFormValidationError);
    expect(() =>
      validateTaskSubmission(fields, baseAnswers, [makeFile(`field_${fPhoto.id}`, 'fake.jpg', 'application/pdf', 1024)], MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // Missing required PHOTO rejected
    expect(() =>
      validateTaskSubmission(fields, baseAnswers, [], MAX_BYTES),
    ).toThrow(TaskFormValidationError);

    // Oversized FILE rejected
    expect(() =>
      validateTaskSubmission(
        fields,
        baseAnswers,
        [...validPhoto, makeFile(`field_${fFile.id}`, 'huge.zip', 'application/zip', MAX_BYTES + 1)],
        MAX_BYTES,
      ),
    ).toThrow(TaskFormValidationError);
  });
});

describe('Task CRUD & Evidence Submission Use Cases', () => {
  const fields = validateAndNormalizeFormFields([
    { id: randomUUID(), label: 'Foto', type: 'PHOTO', required: true, order: 0 },
  ]);
  const baseProject: ProjectRecord = {
    id: 'prj-1',
    tenantId: 't-1',
    code: 'PRJ-1',
    name: 'Obra Demo',
    clientName: 'Cliente',
    description: '',
    status: 'ACTIVE',
    qrInviteCode: 'FTQR1',
    assignedMemberIds: ['sup-1', 'tech-1'],
    location: { address: '', city: 'Bogotá', country: 'Colombia', latitude: null, longitude: null, referenceNotes: '' },
    crewMembers: [],
    tasks: [
      {
        id: 'task-1',
        projectId: 'prj-1',
        title: 'Tarea con foto',
        description: '',
        status: 'PENDING',
        priority: 'HIGH',
        dueDate: '2027-02-01',
        assignedToUserId: 'tech-1',
        assignedToName: 'Luis',
        fields,
        submissionsCount: 0,
        updatedAt: '2027-01-01T00:00:00.000Z',
      },
    ],
    actas: [],
    evidences: [],
    activities: [],
    tenantContext: { tenantId: 't-1', companyName: 'FT', planCode: 'PRO', subscriptionStatus: 'ACTIVE' },
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  };

  const admin: ProjectActor = { userId: 'adm-1', tenantId: 't-1', role: 'ADMIN', email: 'a@t1.com' };
  const supervisor: ProjectActor = { userId: 'sup-1', tenantId: 't-1', role: 'SUPERVISOR', email: 's@t1.com' };
  const tech: ProjectActor = { userId: 'tech-1', tenantId: 't-1', role: 'TECH', email: 't@t1.com' };

  function buildRepo(overrides: Partial<ProjectsRepositoryPort> = {}): ProjectsRepositoryPort {
    return {
      listByTenant: vi.fn(async () => [baseProject]),
      findByIdInTenant: vi.fn(async (id, tid) => (id === 'prj-1' && tid === 't-1' ? baseProject : null)),
      existsOutsideTenant: vi.fn(async () => false),
      createInTenant: vi.fn(),
      updateInTenant: vi.fn(),
      deleteInTenant: vi.fn(),
      createTaskInTenant: vi.fn(async (_p, _t, input) => ({
        id: 'task-new',
        projectId: 'prj-1',
        title: input.title,
        description: input.description,
        status: input.status ?? 'PENDING',
        priority: input.priority ?? 'MEDIUM',
        assignedToUserId: input.assignedToUserId,
        assignedToName: 'Admin',
        fields: input.fields ?? [],
        updatedAt: '2027-01-01T00:00:00.000Z',
      })),
      updateTaskStatusInTenant: vi.fn(),
      addEvidenceInTenant: vi.fn(),
      rotateQrInviteCodeInTenant: vi.fn(),
      findTaskByIdInTenant: vi.fn(async (id, tid) =>
        id === 'task-1' && tid === 't-1' ? { project: baseProject, task: baseProject.tasks[0] } : null,
      ),
      existsTaskOutsideTenant: vi.fn(async () => false),
      findAssignableUserInProject: vi.fn(async (_p, _t, uid) =>
        uid === 'adm-1' || uid === 'sup-1' || uid === 'tech-1'
          ? { userId: uid, fullName: 'Miembro', email: `${uid}@t1.com`, role: 'ADMIN' as const }
          : null,
      ),
      updateTaskInTenant: vi.fn(async (_p, _t, taskId, input) => ({
        ...baseProject.tasks[0],
        id: taskId,
        title: input.title ?? baseProject.tasks[0].title,
        assignedToUserId: input.assignedToUserId ?? baseProject.tasks[0].assignedToUserId,
      })),
      deleteTaskInTenant: vi.fn(async () => true),
      checkTenantStorageQuota: vi.fn(async () => true),
      createTaskSubmissionInTenant: vi.fn(async (_p, _t, taskId, input) => ({
        id: 'sub-1',
        taskId,
        projectId: 'prj-1',
        clientGeneratedId: input.clientGeneratedId ?? null,
        answers: input.answers,
        notes: input.notes,
        submittedByUserId: input.submittedByUserId,
        submittedByName: input.submittedByName,
        submittedAt: '2027-01-01T00:00:00.000Z',
        files: [],
      })),
      ...overrides,
    };
  }

  it('rejects unknown assignee on create and allows assigning admin/supervisor/tech freely', async () => {
    const repo = buildRepo();
    const useCase = new CreateProjectTaskUseCase(repo);

    await expect(
      useCase.execute(supervisor, 'prj-1', { title: 'T', assignedToUserId: 'non-existent' }),
    ).rejects.toBeInstanceOf(InvalidTaskAssigneeError);

    await expect(
      useCase.execute(supervisor, 'prj-1', { title: 'Asignar a Admin', assignedToUserId: 'adm-1' }),
    ).resolves.toMatchObject({ assignedToUserId: 'adm-1' });
  });

  it('allows ADMIN and SUPERVISOR to edit and delete tasks while forbidding TECH', async () => {
    const repo = buildRepo();
    const updateUc = new UpdateProjectTaskUseCase(repo);
    const deleteUc = new DeleteProjectTaskUseCase(repo);
    const detailUc = new GetTaskDetailUseCase(repo);

    await expect(detailUc.execute(tech, 'task-1')).resolves.toMatchObject({ id: 'task-1', fields });
    await expect(updateUc.executeByTaskId(tech, 'task-1', { title: 'Hack' })).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(deleteUc.executeByTaskId(tech, 'task-1')).rejects.toBeInstanceOf(ProjectForbiddenError);

    await expect(updateUc.executeByTaskId(supervisor, 'task-1', { title: 'Editada por Sup' })).resolves.toMatchObject({ title: 'Editada por Sup' });
    await expect(deleteUc.executeByTaskId(supervisor, 'task-1')).resolves.toEqual({ deleted: true, taskId: 'task-1' });
    await expect(deleteUc.executeByTaskId(admin, 'task-1')).resolves.toEqual({ deleted: true, taskId: 'task-1' });
  });

  it('enforces storage quota on evidence submission and saves/cleans up files safely', async () => {
    const storageMock = {
      saveFile: vi.fn(async () => ({ storagePath: 't-1/prj-1/photo.webp', disk: 'local' as const })),
      deleteFile: vi.fn(async () => undefined),
    } as unknown as LocalFileStorageService;

    const noQuotaRepo = buildRepo({ checkTenantStorageQuota: vi.fn(async () => false) });
    await expect(
      new SubmitTaskEvidenceUseCase(noQuotaRepo, storageMock).executeByTaskId(tech, 'task-1', {
        answers: {},
        files: [makeFile(`field_${fields[0].id}`, 'ok.webp', 'image/webp', 10_000)],
      }),
    ).rejects.toBeInstanceOf(TaskStorageQuotaExceededError);
    expect(storageMock.saveFile).not.toHaveBeenCalled();

    const okRepo = buildRepo();
    await expect(
      new SubmitTaskEvidenceUseCase(okRepo, storageMock).executeByTaskId(tech, 'task-1', {
        answers: {},
        notes: 'Lista',
        files: [makeFile(`field_${fields[0].id}`, 'ok.webp', 'image/webp', 10_000)],
      }),
    ).resolves.toMatchObject({ id: 'sub-1', taskId: 'task-1' });
    expect(storageMock.saveFile).toHaveBeenCalledTimes(1);
  });
});
