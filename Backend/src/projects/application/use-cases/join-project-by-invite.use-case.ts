import bcrypt from 'bcrypt';
import { normalizeInviteCode } from '../../../project-invites/utils/invite-code.util.js';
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
  return normalizeInviteCode(rawInput);
}

export type MemberLimitChecker = (
  tenantId: string,
  role: InvitedCrewRole,
  projectId: string,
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
      qrInviteCode: normalizeInviteCode(match.qrInviteCode),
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

    // If the invite row pins an assigned role, enforce it regardless of client input.
    // On project-level codes, only TECH or invited SUPERVISOR are permitted (never ADMIN).
    const role: InvitedCrewRole = match.assignedRole
      ? match.assignedRole === 'SUPERVISOR'
        ? 'SUPERVISOR'
        : 'TECH'
      : input.role === 'SUPERVISOR'
        ? 'SUPERVISOR'
        : 'TECH';

    // Technicians and invited supervisors never pay; limits belong to the ADMIN's tenant.
    if (this.assertCanAddMember) {
      await this.assertCanAddMember(match.tenantId, role, match.projectId);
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
      ...(match.inviteId ? { inviteId: match.inviteId } : {}),
      membershipStatus: 'PENDING',
    });

    return {
      userId: created.userId,
      tenantId: created.tenantId,
      projectId: match.projectId,
      projectName: match.projectName,
      companyName: match.companyName,
      plate: match.invitePlateCode,
      email: created.email,
      role: created.role,
      membershipStatus: 'PENDING',
      requiresPayment: false,
    };
  }
}
