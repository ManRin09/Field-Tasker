import { createHash, randomBytes, randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma, SubscriptionStatus, UserRole } from '@prisma/client';
import { PrismaService } from '../../../shared/prisma/prisma.service.js';
import type {
  InvitedCrewRole,
  ProjectActaItem,
  ProjectActivityItem,
  ProjectCrewMember,
  ProjectEvidenceItem,
  ProjectInviteMatch,
  ProjectRecord,
  ProjectTaskItem,
  ProjectTaskStatus,
  ProjectTenantContext,
  ProjectUserRole,
} from '../../domain/entities/project.entity.js';
import { InviteEmailAlreadyRegisteredError } from '../../domain/errors/project-domain.errors.js';
import type {
  CreateProjectPersistenceInput,
  CreateProjectTaskPersistenceInput,
  ProjectsRepositoryPort,
  RegisteredInvitedMember,
  RegisterInvitedMemberInput,
  TenantProjectUsageStats,
  UpdateProjectPersistenceInput,
  UploadEvidencePersistenceInput,
} from '../../domain/ports/projects.repository.port.js';

function deriveDeterministicPlateCode(seed: string): string {
  const hash = createHash('sha256').update(seed, 'utf8').digest();
  const num = hash.readUInt32BE(0) % 900_000;
  return String(100_000 + num);
}

function generateRandomPlateCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

interface MutableProjectState {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  clientName: string;
  description: string;
  status: 'ACTIVE' | 'PAUSED' | 'COMPLETED';
  qrInviteCode: string;
  invitePlateCode: string;
  location: {
    address: string;
    city: string;
    country: string;
    latitude: number | null;
    longitude: number | null;
    referenceNotes: string;
  };
  tasks: ProjectTaskItem[];
  actas: ProjectActaItem[];
  evidences: ProjectEvidenceItem[];
  activities: ProjectActivityItem[];
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class PrismaProjectsRepository implements ProjectsRepositoryPort {
  private readonly storeByTenant = new Map<string, MutableProjectState[]>();

  constructor(private readonly prisma: PrismaService) {}

  async listByTenant(tenantId: string): Promise<readonly ProjectRecord[]> {
    const [tenantContext, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    return projects.map((item) =>
      this.toRecord(item, crewMembers, tenantContext),
    );
  }

  async getTenantUsageStats(
    tenantId: string,
  ): Promise<TenantProjectUsageStats> {
    const [, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    const now = new Date();
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();

    let evidencesThisMonth = 0;
    for (const project of projects) {
      for (const evidence of project.evidences) {
        const uploadedDate = new Date(evidence.uploadedAt);
        if (
          !Number.isNaN(uploadedDate.getTime()) &&
          uploadedDate.getUTCFullYear() === currentYear &&
          uploadedDate.getUTCMonth() === currentMonth
        ) {
          evidencesThisMonth += 1;
        }
      }
    }

    return {
      projects: projects.length,
      evidencesThisMonth,
    };
  }

  async findByIdInTenant(
    projectId: string,
    tenantId: string,
  ): Promise<ProjectRecord | null> {
    const [tenantContext, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    const found = projects.find(
      (item) => item.id === projectId || item.code === projectId,
    );
    return found ? this.toRecord(found, crewMembers, tenantContext) : null;
  }

  async existsOutsideTenant(
    projectId: string,
    tenantId: string,
  ): Promise<boolean> {
    for (const [ownerTenantId, projects] of this.storeByTenant.entries()) {
      if (ownerTenantId === tenantId) {
        continue;
      }
      if (
        projects.some(
          (item) => item.id === projectId || item.code === projectId,
        )
      ) {
        return true;
      }
    }
    return false;
  }

  async createInTenant(
    input: CreateProjectPersistenceInput,
  ): Promise<ProjectRecord> {
    const [tenantContext, crewMembers] = await this.loadTenantData(
      input.tenantId,
    );
    const projects = this.ensureTenantProjects(input.tenantId, crewMembers);
    const now = new Date().toISOString();
    const shortId = randomBytes(3).toString('hex').toUpperCase();
    const id = `prj-${shortId.toLowerCase()}`;

    const created: MutableProjectState = {
      id,
      tenantId: input.tenantId,
      code: `PRJ-${shortId}`,
      name: input.name,
      clientName: input.clientName,
      description: input.description,
      status: 'ACTIVE',
      qrInviteCode: `FT-QR-${shortId}-${randomBytes(2).toString('hex').toUpperCase()}`,
      invitePlateCode: generateRandomPlateCode(),
      location: { ...input.location },
      tasks: [],
      actas: [],
      evidences: [],
      activities: [
        {
          id: `act-${randomBytes(4).toString('hex')}`,
          type: 'PROJECT',
          actorName: input.actorName,
          summary: `Proyecto "${input.name}" creado.`,
          occurredAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    };

    projects.unshift(created);
    return this.toRecord(created, crewMembers, tenantContext);
  }

  async updateInTenant(
    projectId: string,
    tenantId: string,
    data: UpdateProjectPersistenceInput,
    actorName: string,
  ): Promise<ProjectRecord | null> {
    const [tenantContext, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    const target = projects.find(
      (item) => item.id === projectId || item.code === projectId,
    );
    if (!target) {
      return null;
    }

    const now = new Date().toISOString();
    if (data.name !== undefined) target.name = data.name.trim();
    if (data.clientName !== undefined)
      target.clientName = data.clientName.trim();
    if (data.description !== undefined)
      target.description = data.description.trim();
    if (data.status !== undefined) target.status = data.status;
    if (data.address !== undefined)
      target.location.address = data.address.trim();
    if (data.city !== undefined) target.location.city = data.city.trim();
    if (data.country !== undefined)
      target.location.country = data.country.trim();
    if (data.referenceNotes !== undefined) {
      target.location.referenceNotes = data.referenceNotes.trim();
    }

    target.updatedAt = now;
    target.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'PROJECT',
      actorName,
      summary: 'Actualizó la configuración general del proyecto.',
      occurredAt: now,
    });

    return this.toRecord(target, crewMembers, tenantContext);
  }

  async deleteInTenant(projectId: string, tenantId: string): Promise<boolean> {
    const [, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    const index = projects.findIndex(
      (item) => item.id === projectId || item.code === projectId,
    );
    if (index === -1) {
      return false;
    }
    projects.splice(index, 1);
    return true;
  }

  async createTaskInTenant(
    projectId: string,
    tenantId: string,
    input: CreateProjectTaskPersistenceInput,
  ): Promise<ProjectTaskItem | null> {
    const [, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    const target = projects.find(
      (item) => item.id === projectId || item.code === projectId,
    );
    if (!target) {
      return null;
    }

    const now = new Date().toISOString();
    const assignee = input.assignedToUserId
      ? crewMembers.find((member) => member.userId === input.assignedToUserId)
      : undefined;

    const newTask: ProjectTaskItem = {
      id: `tsk-${randomBytes(4).toString('hex')}`,
      title: input.title,
      description: input.description,
      status: 'PENDING',
      assignedToUserId: assignee?.userId ?? input.assignedToUserId,
      assignedToName: assignee?.fullName ?? null,
      updatedAt: now,
    };

    target.tasks.unshift(newTask);
    target.updatedAt = now;
    target.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName: input.actorName,
      summary: `Asignó la tarea "${newTask.title}".`,
      occurredAt: now,
    });

    return newTask;
  }

  async updateTaskStatusInTenant(
    projectId: string,
    tenantId: string,
    taskId: string,
    status: ProjectTaskStatus,
    actorName: string,
  ): Promise<ProjectTaskItem | null> {
    const [, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    const target = projects.find(
      (item) => item.id === projectId || item.code === projectId,
    );
    if (!target) {
      return null;
    }

    const index = target.tasks.findIndex((item) => item.id === taskId);
    if (index === -1) {
      return null;
    }

    const now = new Date().toISOString();
    const updatedTask: ProjectTaskItem = {
      ...target.tasks[index],
      status,
      updatedAt: now,
    };
    target.tasks[index] = updatedTask;
    target.updatedAt = now;
    target.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'TASK',
      actorName,
      summary: `Cambió el estado de "${updatedTask.title}" a ${status}.`,
      occurredAt: now,
    });

    return updatedTask;
  }

  async addEvidenceInTenant(
    projectId: string,
    tenantId: string,
    input: UploadEvidencePersistenceInput,
  ): Promise<ProjectEvidenceItem | null> {
    const [, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    const target = projects.find(
      (item) => item.id === projectId || item.code === projectId,
    );
    if (!target) {
      return null;
    }

    const now = new Date().toISOString();
    const evidence: ProjectEvidenceItem = {
      id: `evd-${randomBytes(4).toString('hex')}`,
      title: input.title,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      uploadedByName: input.uploadedByName,
      uploadedAt: now,
      taskId: input.taskId,
    };

    target.evidences.unshift(evidence);
    target.updatedAt = now;
    target.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'EVIDENCE',
      actorName: input.uploadedByName,
      summary: `Subió evidencia "${evidence.title}" (${evidence.fileName}).`,
      occurredAt: now,
    });

    return evidence;
  }

  async rotateQrInviteCodeInTenant(
    projectId: string,
    tenantId: string,
    actorName: string,
  ): Promise<string | null> {
    const [, crewMembers] = await this.loadTenantData(tenantId);
    const projects = this.ensureTenantProjects(tenantId, crewMembers);
    const target = projects.find(
      (item) => item.id === projectId || item.code === projectId,
    );
    if (!target) {
      return null;
    }

    const now = new Date().toISOString();
    const nextCode = `FT-QR-${randomBytes(4).toString('hex').toUpperCase()}`;
    target.qrInviteCode = nextCode;
    target.invitePlateCode = generateRandomPlateCode();
    target.updatedAt = now;
    target.activities.unshift({
      id: `act-${randomBytes(4).toString('hex')}`,
      type: 'CREW',
      actorName,
      summary: 'Regeneró el código QR de acceso para cuadrillas.',
      occurredAt: now,
    });

    return nextCode;
  }

  async findInviteByCode(rawCode: string): Promise<ProjectInviteMatch | null> {
    const normalized = rawCode.trim().toUpperCase();
    const digitsOnly = normalized.replace(/[^0-9]/g, '');

    if (!normalized) {
      return null;
    }

    const matchInMemory = this.findStateByCode(normalized, digitsOnly);
    if (matchInMemory) {
      return this.buildInviteMatch(matchInMemory.tenantId, matchInMemory.state);
    }

    const tenants = await this.prisma.tenant.findMany({
      include: { subscription: true },
    });

    for (const tenant of tenants) {
      const crewMembers: ProjectCrewMember[] = [];
      const projects = this.ensureTenantProjects(tenant.id, crewMembers);
      const found = projects.find(
        (item) =>
          item.qrInviteCode.toUpperCase() === normalized ||
          (digitsOnly.length === 6 && item.invitePlateCode === digitsOnly),
      );
      if (found) {
        return {
          projectId: found.id,
          projectCode: found.code,
          projectName: found.name,
          tenantId: tenant.id,
          companyName: tenant.name,
          tenantActive:
            tenant.subscription?.status === SubscriptionStatus.ACTIVE,
          qrInviteCode: found.qrInviteCode,
          invitePlateCode: found.invitePlateCode,
        };
      }
    }

    return null;
  }

  async registerInvitedMember(
    input: RegisterInvitedMemberInput,
  ): Promise<RegisteredInvitedMember> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });
    if (existing) {
      throw new InviteEmailAlreadyRegisteredError(normalizedEmail);
    }

    const prismaRole =
      input.role === 'SUPERVISOR' ? UserRole.SUPERVISOR : UserRole.TECH;

    try {
      const created = await this.prisma.user.create({
        data: {
          tenantId: input.tenantId,
          fullName: input.fullName.trim(),
          email: normalizedEmail,
          phone: input.phone.trim(),
          passwordHash: input.passwordHash,
          role: prismaRole,
          isActive: true,
        },
        select: {
          id: true,
          tenantId: true,
          email: true,
          fullName: true,
          role: true,
        },
      });

      const projects = this.storeByTenant.get(input.tenantId);
      const project = projects?.find((item) => item.id === input.projectId);
      if (project) {
        const now = new Date().toISOString();
        project.updatedAt = now;
        project.activities.unshift({
          id: `act-${randomBytes(4).toString('hex')}`,
          type: 'CREW',
          actorName: created.fullName,
          summary: `Se unió al proyecto como ${created.role} mediante invitación (sin pago).`,
          occurredAt: now,
        });
      }

      return {
        userId: created.id,
        tenantId: created.tenantId,
        email: created.email,
        fullName: created.fullName,
        role: created.role as InvitedCrewRole,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new InviteEmailAlreadyRegisteredError(normalizedEmail);
      }
      throw error;
    }
  }

  private findStateByCode(
    normalized: string,
    digitsOnly: string,
  ): { tenantId: string; state: MutableProjectState } | null {
    for (const [tenantId, projects] of this.storeByTenant.entries()) {
      for (const state of projects) {
        if (
          state.qrInviteCode.toUpperCase() === normalized ||
          (digitsOnly.length === 6 && state.invitePlateCode === digitsOnly)
        ) {
          return { tenantId, state };
        }
      }
    }
    return null;
  }

  private async buildInviteMatch(
    tenantId: string,
    state: MutableProjectState,
  ): Promise<ProjectInviteMatch | null> {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { subscription: true },
    });
    if (!tenant) {
      return null;
    }
    return {
      projectId: state.id,
      projectCode: state.code,
      projectName: state.name,
      tenantId: tenant.id,
      companyName: tenant.name,
      tenantActive: tenant.subscription?.status === SubscriptionStatus.ACTIVE,
      qrInviteCode: state.qrInviteCode,
      invitePlateCode: state.invitePlateCode,
    };
  }

  private async loadTenantData(
    tenantId: string,
  ): Promise<[ProjectTenantContext, readonly ProjectCrewMember[]]> {
    const [tenant, users] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        include: { subscription: true },
      }),
      this.prisma.user.findMany({
        where: { tenantId },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          isActive: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const tenantContext: ProjectTenantContext = {
      tenantId,
      companyName: tenant?.name ?? 'Organización FieldTasker',
      planCode: tenant?.subscription?.planCode ?? null,
      subscriptionStatus: tenant?.subscription?.status ?? null,
    };

    const crewMembers: ProjectCrewMember[] = users.map((user) => ({
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role as ProjectUserRole,
      isActive: user.isActive,
    }));

    return [tenantContext, crewMembers];
  }

  private ensureTenantProjects(
    tenantId: string,
    crewMembers: readonly ProjectCrewMember[],
  ): MutableProjectState[] {
    const existing = this.storeByTenant.get(tenantId);
    if (existing) {
      return existing;
    }

    const firstTech =
      crewMembers.find((member) => member.role === 'TECH') ?? crewMembers[0];
    const now = new Date().toISOString();
    const initial: MutableProjectState[] = [
      {
        id: 'torre-norte',
        tenantId,
        code: 'PRJ-4092',
        name: 'Instalación Torre Norte',
        clientName: 'Consorcio Infraestructura Norte S.A.S.',
        description:
          'Despliegue de nodos CCTV IP, tendido de fibra óptica troncal y certificación de tableros eléctricos en Torre Norte.',
        status: 'ACTIVE',
        qrInviteCode: `FT-TN-${tenantId.slice(-4).toUpperCase()}-4092`,
        invitePlateCode: deriveDeterministicPlateCode(`${tenantId}:torre-norte`),
        location: {
          address: 'Calle 127 # 15-40, Torre Norte — Subestación Piso 4',
          city: 'Bogotá',
          country: 'Colombia',
          latitude: 4.7039,
          longitude: -74.0417,
          referenceNotes: 'Ingreso por portería de contratistas con dotación dieléctrica.',
        },
        tasks: [
          {
            id: 'tsk-cctv-01',
            title: 'Instalación de 6 cámaras domo IP en perímetro norte',
            description: 'Montaje, direccionamiento IP y validación de ángulo nocturno.',
            status: 'COMPLETED',
            assignedToUserId: firstTech?.userId ?? null,
            assignedToName: firstTech?.fullName ?? null,
            updatedAt: now,
          },
          {
            id: 'tsk-fibra-02',
            title: 'Tendido y certificación de fibra óptica troncal',
            description: 'Empalmes por fusión y prueba OTDR en rack principal.',
            status: 'IN_PROGRESS',
            assignedToUserId: firstTech?.userId ?? null,
            assignedToName: firstTech?.fullName ?? null,
            updatedAt: now,
          },
          {
            id: 'tsk-tablero-03',
            title: 'Pruebas de carga y rotulado de tablero eléctrico',
            description: 'Medición de continuidad, tierra y registro fotográfico final.',
            status: 'PENDING',
            assignedToUserId: firstTech?.userId ?? null,
            assignedToName: firstTech?.fullName ?? null,
            updatedAt: now,
          },
        ],
        actas: [
          {
            id: 'acta-4092-01',
            code: 'ACTA-4092-01',
            title: 'Entrega parcial · Circuito CCTV perímetro norte',
            clientSignerName: 'Ing. Carlos Mendoza',
            signedAt: now,
            status: 'SIGNED',
            pdfUrl: '/projects/torre-norte/actas/acta-4092-01/pdf',
          },
        ],
        evidences: [
          {
            id: 'evd-4092-01',
            title: 'Rack principal certificado',
            fileName: 'rack-torre-norte-01.webp',
            mimeType: 'image/webp',
            sizeBytes: 248_320,
            uploadedByName: firstTech?.fullName ?? 'Cuadrilla Norte',
            uploadedAt: now,
            taskId: 'tsk-cctv-01',
          },
        ],
        activities: [
          {
            id: 'act-init-01',
            type: 'ACTA',
            actorName: 'Ing. Carlos Mendoza',
            summary: 'Firmó el acta ACTA-4092-01 de entrega parcial.',
            occurredAt: now,
          },
          {
            id: 'act-init-02',
            type: 'EVIDENCE',
            actorName: firstTech?.fullName ?? 'Cuadrilla Norte',
            summary: 'Cargó evidencia comprimida rack-torre-norte-01.webp (242 KB).',
            occurredAt: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
    ];

    this.storeByTenant.set(tenantId, initial);
    return initial;
  }

  private toRecord(
    state: MutableProjectState,
    crewMembers: readonly ProjectCrewMember[],
    tenantContext: ProjectTenantContext,
  ): ProjectRecord {
    return {
      ...state,
      location: { ...state.location },
      crewMembers,
      tasks: [...state.tasks],
      actas: [...state.actas],
      evidences: [...state.evidences],
      activities: [...state.activities],
      tenantContext,
    };
  }
}
