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

export class ManageProjectMembersUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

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
