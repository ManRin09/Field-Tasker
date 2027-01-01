import type {
  ProjectActor,
  ProjectUserRole,
} from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectMemberNotFoundError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';

export type MemberRoleLimitChecker = (
  tenantId: string,
  role: 'TECH' | 'SUPERVISOR',
  projectId: string,
) => Promise<void>;

export interface UpdateProjectMemberStatusResult {
  readonly projectId: string;
  readonly userId: string;
  readonly status: 'APPROVED' | 'REJECTED';
  readonly role: ProjectUserRole;
}

export interface RemoveProjectMemberResult {
  readonly removed: true;
  readonly projectId: string;
  readonly userId: string;
}

export interface UpdateProjectMemberRoleResult {
  readonly projectId: string;
  readonly userId: string;
  readonly previousRole: ProjectUserRole;
  readonly role: 'TECH' | 'SUPERVISOR';
  readonly changed: boolean;
}

export interface UpdateProjectMemberActiveResult {
  readonly projectId: string;
  readonly userId: string;
  readonly role: ProjectUserRole;
  readonly isActive: boolean;
  readonly changed: boolean;
}

export class ManageProjectMembersUseCase {
  constructor(
    private readonly projectsRepository: ProjectsRepositoryPort,
    private readonly assertCanChangeMemberRole?: MemberRoleLimitChecker,
  ) {}

  async approveMember(
    actor: ProjectActor,
    projectId: string,
    targetUserId: string,
  ): Promise<UpdateProjectMemberStatusResult> {
    return this.changeMemberStatus(actor, projectId, targetUserId, 'APPROVED');
  }

  async rejectMember(
    actor: ProjectActor,
    projectId: string,
    targetUserId: string,
  ): Promise<UpdateProjectMemberStatusResult> {
    return this.changeMemberStatus(actor, projectId, targetUserId, 'REJECTED');
  }

  async updateMemberRole(
    actor: ProjectActor,
    projectId: string,
    targetUserId: string,
    targetRole: string,
  ): Promise<UpdateProjectMemberRoleResult> {
    this.assertAdmin(actor);

    if (targetRole !== 'TECH' && targetRole !== 'SUPERVISOR') {
      throw new ProjectForbiddenError(
        'Solo se permite asignar el rol TECH o SUPERVISOR.',
      );
    }

    const project = await this.requireProjectInTenant(actor, projectId);
    const normalizedUserId = targetUserId.trim();

    if (
      !this.projectsRepository.findMemberInTenant ||
      !this.projectsRepository.updateMemberRoleInTenant
    ) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    const member = await this.projectsRepository.findMemberInTenant(
      project.id,
      actor.tenantId,
      normalizedUserId,
    );
    if (!member) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    if (member.role === 'ADMIN') {
      throw new ProjectForbiddenError(
        'No se puede modificar el rol de un administrador.',
      );
    }

    if (member.role === targetRole) {
      return {
        projectId: project.id,
        userId: normalizedUserId,
        previousRole: member.role,
        role: targetRole,
        changed: false,
      };
    }

    if (this.assertCanChangeMemberRole) {
      await this.assertCanChangeMemberRole(
        actor.tenantId,
        targetRole,
        project.id,
      );
    }

    const updated = await this.projectsRepository.updateMemberRoleInTenant(
      project.id,
      actor.tenantId,
      normalizedUserId,
      targetRole,
      actor.email,
    );
    if (!updated) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    return {
      projectId: project.id,
      userId: normalizedUserId,
      previousRole: member.role,
      role: targetRole,
      changed: true,
    };
  }

  async setMemberActiveState(
    actor: ProjectActor,
    projectId: string,
    targetUserId: string,
    isActive: boolean,
  ): Promise<UpdateProjectMemberActiveResult> {
    this.assertAdmin(actor);

    const project = await this.requireProjectInTenant(actor, projectId);
    const normalizedUserId = targetUserId.trim();

    if (
      !this.projectsRepository.findMemberInTenant ||
      !this.projectsRepository.updateMemberActiveInTenant
    ) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    const member = await this.projectsRepository.findMemberInTenant(
      project.id,
      actor.tenantId,
      normalizedUserId,
    );
    if (!member) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    if (member.role === 'ADMIN') {
      throw new ProjectForbiddenError(
        'No se puede desactivar a un administrador del proyecto.',
      );
    }

    if (member.status !== 'APPROVED') {
      throw new ProjectForbiddenError(
        'Solo puedes activar o desactivar miembros aprobados del proyecto.',
      );
    }

    const currentActive = member.isActive ?? true;
    if (currentActive === isActive) {
      return {
        projectId: project.id,
        userId: normalizedUserId,
        role: member.role,
        isActive,
        changed: false,
      };
    }

    if (
      isActive &&
      this.assertCanChangeMemberRole &&
      (member.role === 'TECH' || member.role === 'SUPERVISOR')
    ) {
      await this.assertCanChangeMemberRole(
        actor.tenantId,
        member.role,
        project.id,
      );
    }

    const updated = await this.projectsRepository.updateMemberActiveInTenant(
      project.id,
      actor.tenantId,
      normalizedUserId,
      isActive,
      actor.email,
    );
    if (!updated) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    return {
      projectId: project.id,
      userId: normalizedUserId,
      role: updated.role,
      isActive: updated.isActive,
      changed: true,
    };
  }

  async removeMember(
    actor: ProjectActor,
    projectId: string,
    targetUserId: string,
  ): Promise<RemoveProjectMemberResult> {
    this.assertAdmin(actor);
    const project = await this.requireProjectInTenant(actor, projectId);
    const normalizedUserId = targetUserId.trim();

    if (!this.projectsRepository.removeMemberInTenant) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    const result = await this.projectsRepository.removeMemberInTenant(
      project.id,
      actor.tenantId,
      normalizedUserId,
      actor.email,
    );

    if (result === 'CANNOT_REMOVE_ADMIN') {
      throw new ProjectForbiddenError(
        'No se puede expulsar a un administrador del proyecto.',
      );
    }

    if (result === 'NOT_FOUND') {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    return {
      removed: true,
      projectId: project.id,
      userId: normalizedUserId,
    };
  }

  private async changeMemberStatus(
    actor: ProjectActor,
    projectId: string,
    targetUserId: string,
    status: 'APPROVED' | 'REJECTED',
  ): Promise<UpdateProjectMemberStatusResult> {
    this.assertAdmin(actor);
    const project = await this.requireProjectInTenant(actor, projectId);
    const normalizedUserId = targetUserId.trim();

    if (status === 'APPROVED' && this.projectsRepository.findMemberInTenant) {
      const member = await this.projectsRepository.findMemberInTenant(
        project.id,
        actor.tenantId,
        normalizedUserId,
      );
      if (!member) {
        throw new ProjectMemberNotFoundError(normalizedUserId);
      }
      if (member.status === 'APPROVED') {
        return {
          projectId: project.id,
          userId: normalizedUserId,
          status: 'APPROVED',
          role: member.role,
        };
      }
      if (
        this.assertCanChangeMemberRole &&
        (member.role === 'TECH' || member.role === 'SUPERVISOR')
      ) {
        await this.assertCanChangeMemberRole(
          actor.tenantId,
          member.role,
          project.id,
        );
      }
    }

    if (!this.projectsRepository.updateMemberStatusInTenant) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    const updated = await this.projectsRepository.updateMemberStatusInTenant(
      project.id,
      actor.tenantId,
      normalizedUserId,
      status,
      actor.email,
    );

    if (!updated) {
      throw new ProjectMemberNotFoundError(normalizedUserId);
    }

    return updated;
  }

  private assertAdmin(actor: ProjectActor): void {
    if (actor.role !== 'ADMIN') {
      throw new ProjectForbiddenError(
        'Solo un administrador puede gestionar miembros del proyecto.',
      );
    }
  }

  private async requireProjectInTenant(actor: ProjectActor, projectId: string) {
    const normalizedId = projectId.trim();
    const project = await this.projectsRepository.findByIdInTenant(
      normalizedId,
      actor.tenantId,
    );
    if (project) {
      return project;
    }

    const existsOutside = await this.projectsRepository.existsOutsideTenant(
      normalizedId,
      actor.tenantId,
    );
    if (existsOutside) {
      throw new ProjectForbiddenError(
        'No tienes permisos para gestionar miembros de un proyecto de otra empresa.',
      );
    }

    throw new ProjectNotFoundError(normalizedId);
  }
}
