import bcrypt from 'bcrypt';
import type { InvitedCrewRole } from '../../domain/entities/project.entity.js';
import {
  InviteTenantInactiveError,
  ProjectInviteNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type {
  JoinProjectByInviteInputDto,
  JoinProjectByInviteResponseDto,
  ProjectInvitePreviewDto,
} from '../dto/project.dto.js';

const BCRYPT_SALT_ROUNDS = 12;

function extractInviteCode(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return '';
  }

  // Support pasting a full invite URL such as https://.../unirse/FT-TN-1234-4092 or ?code=123456
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const fromQuery =
        parsed.searchParams.get('code') ??
        parsed.searchParams.get('invite') ??
        parsed.searchParams.get('placa');
      if (fromQuery?.trim()) {
        return fromQuery.trim();
      }
      const segments = parsed.pathname
        .split('/')
        .map((segment) => segment.trim())
        .filter(Boolean);
      return segments[segments.length - 1] ?? trimmed;
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

export type MemberLimitChecker = (
  tenantId: string,
  role: InvitedCrewRole,
) => Promise<void>;

export class JoinProjectByInviteUseCase {
  constructor(
    private readonly projectsRepository: ProjectsRepositoryPort,
    private readonly assertCanAddMember?: MemberLimitChecker,
  ) {}

  async resolveInvite(rawCode: string): Promise<ProjectInvitePreviewDto> {
    const code = extractInviteCode(rawCode);
    if (!code || !this.projectsRepository.findInviteByCode) {
      throw new ProjectInviteNotFoundError(rawCode);
    }

    const match = await this.projectsRepository.findInviteByCode(code);
    if (!match) {
      throw new ProjectInviteNotFoundError(code);
    }

    if (!match.tenantActive) {
      throw new InviteTenantInactiveError();
    }

    return {
      projectId: match.projectId,
      projectCode: match.projectCode,
      projectName: match.projectName,
      companyName: match.companyName,
      qrInviteCode: match.qrInviteCode,
      invitePlateCode: match.invitePlateCode,
      allowedRoles: ['TECH', 'SUPERVISOR'],
      requiresPayment: false,
    };
  }

  async join(
    input: JoinProjectByInviteInputDto,
  ): Promise<JoinProjectByInviteResponseDto> {
    const code = extractInviteCode(input.inviteCode);
    if (
      !code ||
      !this.projectsRepository.findInviteByCode ||
      !this.projectsRepository.registerInvitedMember
    ) {
      throw new ProjectInviteNotFoundError(input.inviteCode);
    }

    const match = await this.projectsRepository.findInviteByCode(code);
    if (!match) {
      throw new ProjectInviteNotFoundError(code);
    }

    if (!match.tenantActive) {
      throw new InviteTenantInactiveError();
    }

    // Only TECH or invited SUPERVISOR can join via project invite; ADMIN always goes through billing.
    const role: InvitedCrewRole =
      input.role === 'SUPERVISOR' ? 'SUPERVISOR' : 'TECH';

    // Technicians and invited supervisors never pay; limits belong to the ADMIN's tenant.
    if (this.assertCanAddMember) {
      await this.assertCanAddMember(match.tenantId, role);
    }

    const normalizedEmail = input.email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

    const created = await this.projectsRepository.registerInvitedMember({
      tenantId: match.tenantId,
      projectId: match.projectId,
      fullName: input.fullName.trim(),
      email: normalizedEmail,
      phone: input.phone.trim(),
      passwordHash,
      role,
    });

    return {
      userId: created.userId,
      tenantId: created.tenantId,
      projectId: match.projectId,
      projectName: match.projectName,
      companyName: match.companyName,
      email: created.email,
      role: created.role,
      requiresPayment: false,
    };
  }
}
