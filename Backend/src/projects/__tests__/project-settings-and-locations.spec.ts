import { describe, expect, it, vi } from 'vitest';
import { CreateProjectUseCase } from '../application/use-cases/create-project.use-case.js';
import { GetProjectSettingsUseCase } from '../application/use-cases/get-project-settings.use-case.js';
import { ManageProjectLocationsUseCase } from '../application/use-cases/manage-project-locations.use-case.js';
import { UpdateProjectUseCase } from '../application/use-cases/update-project.use-case.js';
import {
  DEFAULT_PROJECT_SETTINGS,
  type ProjectActor,
  type ProjectMemberLocationRecord,
  type ProjectRecord,
} from '../domain/entities/project.entity.js';
import {
  InvalidProjectSettingsError,
  ProjectForbiddenError,
  TaskFormValidationError,
} from '../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../domain/ports/projects.repository.port.js';
import { validateTaskSubmission } from '../domain/validators/task-form.validator.js';

const admin: ProjectActor = {
  userId: 'admin-1',
  tenantId: 't-1',
  role: 'ADMIN',
  email: 'admin@ft.co',
};
const supervisorActive: ProjectActor = {
  userId: 'sup-1',
  tenantId: 't-1',
  role: 'SUPERVISOR',
  email: 'sup@ft.co',
};
const techActive: ProjectActor = {
  userId: 'tech-1',
  tenantId: 't-1',
  role: 'TECH',
  email: 'tech1@ft.co',
};
const techInactive: ProjectActor = {
  userId: 'tech-inactive',
  tenantId: 't-1',
  role: 'TECH',
  email: 'inactive@ft.co',
};

function makeProject(overrides?: Partial<ProjectRecord>): ProjectRecord {
  const now = '2027-01-01T12:00:00.000Z';
  return {
    id: 'prj-1',
    tenantId: 't-1',
    code: 'PRJ-01',
    name: 'Torre Norte',
    clientName: 'Cliente A',
    description: 'Descripción original',
    status: 'ACTIVE',
    progressPercent: 0,
    qrInviteCode: 'FTQR01',
    location: {
      address: '',
      city: 'Bogotá',
      country: 'Colombia',
      latitude: null,
      longitude: null,
      referenceNotes: '',
    },
    assignedMemberIds: ['admin-1', 'sup-1', 'tech-1'],
    crewMembers: [],
    tasks: [],
    actas: [],
    evidences: [],
    activities: [],
    tenantContext: {
      tenantId: 't-1',
      companyName: 'Empresa Test',
      planCode: 'PRO',
      subscriptionStatus: 'ACTIVE',
    },
    settings: { ...DEFAULT_PROJECT_SETTINGS },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Project Settings, Separate Limits & Team Locations', () => {
  it('supports optional initial location in CreateProjectUseCase and rejects partial or invalid coordinates', async () => {
    let savedProject = makeProject();
    const repo = {
      createInTenant: vi.fn(async (input) => {
        savedProject = makeProject({
          name: input.name,
          location: input.location,
          settings: {
            ...DEFAULT_PROJECT_SETTINGS,
            ...(input.settings ?? {}),
          },
        });
        return savedProject;
      }),
    } as unknown as ProjectsRepositoryPort;

    const createUseCase = new CreateProjectUseCase(repo);

    // Without location (allowed)
    const noLoc = await createUseCase.execute(admin, {
      name: 'Obra Sin GPS',
      city: 'Cali',
    });
    expect(noLoc.settings?.projectLocationEnabled).toBe(false);
    expect(noLoc.settings?.projectLatitude).toBeNull();

    // With location
    const withLoc = await createUseCase.execute(admin, {
      name: 'Obra Con GPS',
      city: 'Bogotá',
      projectLocationEnabled: true,
      projectLatitude: 4.711,
      projectLongitude: -74.0721,
      projectAddress: 'Calle 100 #10-20',
    });
    expect(withLoc.settings?.projectLocationEnabled).toBe(true);
    expect(withLoc.settings?.projectLatitude).toBe(4.711);
    expect(withLoc.settings?.projectLongitude).toBe(-74.0721);
    expect(withLoc.settings?.projectAddress).toBe('Calle 100 #10-20');

    // Partial coordinates rejected
    await expect(
      createUseCase.execute(admin, {
        name: 'Obra Incompleta',
        city: 'Bogotá',
        projectLocationEnabled: true,
        projectLatitude: 4.711,
      }),
    ).rejects.toBeInstanceOf(InvalidProjectSettingsError);

    // Out of range rejected
    await expect(
      createUseCase.execute(admin, {
        name: 'Obra Inválida',
        city: 'Bogotá',
        projectLocationEnabled: true,
        projectLatitude: 95,
        projectLongitude: -74,
      }),
    ).rejects.toBeInstanceOf(InvalidProjectSettingsError);
  });

  it('reads/updates all 5 settings blocks independently, validates > 0 MB, and preserves untouched fields on description update', async () => {
    let current = makeProject({
      settings: {
        ...DEFAULT_PROJECT_SETTINGS,
        fileLimitEnabled: true,
        fileMaxSizeMb: 15,
        photoLimitEnabled: true,
        photoMaxSizeMb: 3,
      },
    });
    const repo = {
      findByIdInTenant: vi.fn(async () => current),
      existsOutsideTenant: vi.fn(async () => false),
      updateInTenant: vi.fn(async (_id, _t, data) => {
        current = makeProject({
          ...current,
          description: data.description ?? current.description,
          settings: data.settings
            ? { ...current.settings!, ...data.settings }
            : current.settings,
        });
        return current;
      }),
    } as unknown as ProjectsRepositoryPort;

    const getSettings = new GetProjectSettingsUseCase(repo);
    const updateProject = new UpdateProjectUseCase(repo);

    // ADMIN and active SUPERVISOR can read settings; TECH cannot
    const readBySup = await getSettings.execute(supervisorActive, 'prj-1');
    expect(readBySup.fileMaxSizeMb).toBe(15);
    expect(readBySup.photoMaxSizeMb).toBe(3);
    await expect(getSettings.execute(techActive, 'prj-1')).rejects.toBeInstanceOf(
      ProjectForbiddenError,
    );

    // Partial description update does NOT overwrite settings
    const descUpdated = await updateProject.execute(admin, 'prj-1', {
      description: 'Nueva descripción',
    });
    expect(descUpdated.description).toBe('Nueva descripción');
    expect(descUpdated.settings?.fileMaxSizeMb).toBe(15);
    expect(descUpdated.settings?.photoMaxSizeMb).toBe(3);

    // Rejects <= 0 when enabled
    await expect(
      updateProject.execute(admin, 'prj-1', {
        fileLimitEnabled: true,
        fileMaxSizeMb: 0,
      }),
    ).rejects.toBeInstanceOf(InvalidProjectSettingsError);

    await expect(
      updateProject.execute(admin, 'prj-1', {
        photoLimitEnabled: true,
        photoMaxSizeMb: -2,
      }),
    ).rejects.toBeInstanceOf(InvalidProjectSettingsError);

    // Non-admin blocked from updating
    await expect(
      updateProject.execute(supervisorActive, 'prj-1', { description: 'Hack' }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);
  });

  it('validates PHOTO and FILE sizes independently in validateTaskSubmission', () => {
    const photoFieldId = '11111111-1111-4111-8111-111111111111';
    const fileFieldId = '22222222-2222-4222-8222-222222222222';
    const fields = [
      {
        id: photoFieldId,
        label: 'Foto',
        description: '',
        required: true,
        order: 0,
        type: 'PHOTO' as const,
        config: { multiple: false, maxFiles: 1 },
      },
      {
        id: fileFieldId,
        label: 'Adjunto',
        description: '',
        required: true,
        order: 1,
        type: 'FILE' as const,
        config: { multiple: false, maxFiles: 1 },
      },
    ];

    // PHOTO limit 1 MB, FILE limit 10 MB -> 2 MB PDF passes, 2 MB JPG fails
    expect(() =>
      validateTaskSubmission(
        fields,
        {},
        [
          {
            fieldname: `field_${photoFieldId}`,
            originalName: 'ok.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 500 * 1024,
          },
          {
            fieldname: `field_${fileFieldId}`,
            originalName: 'plano.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 2 * 1024 * 1024,
          },
        ],
        {
          safetyMaxBytes: 100 * 1024 * 1024,
          photoMaxBytes: 1 * 1024 * 1024,
          fileMaxBytes: 10 * 1024 * 1024,
        },
      ),
    ).not.toThrow();

    expect(() =>
      validateTaskSubmission(
        fields,
        {},
        [
          {
            fieldname: `field_${photoFieldId}`,
            originalName: 'pesada.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 2 * 1024 * 1024,
          },
          {
            fieldname: `field_${fileFieldId}`,
            originalName: 'plano.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 2 * 1024 * 1024,
          },
        ],
        {
          safetyMaxBytes: 100 * 1024 * 1024,
          photoMaxBytes: 1 * 1024 * 1024,
          fileMaxBytes: 10 * 1024 * 1024,
        },
      ),
    ).toThrow(TaskFormValidationError);
  });

  it('enforces teamLocationTrackingEnabled and active project membership on ManageProjectLocationsUseCase', async () => {
    let trackingEnabled = false;
    const locations: ProjectMemberLocationRecord[] = [];
    const repo = {
      findByIdInTenant: vi.fn(async () =>
        makeProject({
          settings: {
            ...DEFAULT_PROJECT_SETTINGS,
            teamLocationTrackingEnabled: trackingEnabled,
          },
        }),
      ),
      existsOutsideTenant: vi.fn(async () => false),
      upsertMemberLocationInTenant: vi.fn(async (_p, _t, userId, input) => {
        const rec: ProjectMemberLocationRecord = {
          userId,
          fullName: 'Carlos Tech',
          email: 'tech1@ft.co',
          role: 'TECH',
          latitude: input.latitude,
          longitude: input.longitude,
          accuracy: input.accuracy,
          recordedAt: '2027-01-01T18:00:00.000Z',
        };
        locations.splice(0, locations.length, rec);
        return rec;
      }),
      listActiveTeamLocationsInTenant: vi.fn(async () => locations),
    } as unknown as ProjectsRepositoryPort;

    const useCase = new ManageProjectLocationsUseCase(repo);

    // Rejected while tracking is disabled
    await expect(
      useCase.reportOwnLocation(techActive, 'prj-1', { latitude: 4.71, longitude: -74.07 }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);
    await expect(useCase.listTeamLocations(admin, 'prj-1')).rejects.toBeInstanceOf(
      ProjectForbiddenError,
    );

    trackingEnabled = true;

    // Inactive member rejected
    await expect(
      useCase.reportOwnLocation(techInactive, 'prj-1', { latitude: 4.71, longitude: -74.07 }),
    ).rejects.toBeInstanceOf(ProjectForbiddenError);

    // Active TECH reports location
    const saved = await useCase.reportOwnLocation(techActive, 'prj-1', {
      latitude: 4.711,
      longitude: -74.072,
      accuracy: 12.5,
    });
    expect(saved.userId).toBe('tech-1');
    expect(saved.accuracy).toBe(12.5);

    // ADMIN and active SUPERVISOR can list; TECH cannot
    const listed = await useCase.listTeamLocations(admin, 'prj-1');
    expect(listed).toHaveLength(1);
    await expect(useCase.listTeamLocations(supervisorActive, 'prj-1')).resolves.toHaveLength(1);
    await expect(useCase.listTeamLocations(techActive, 'prj-1')).rejects.toBeInstanceOf(
      ProjectForbiddenError,
    );
  });
});
