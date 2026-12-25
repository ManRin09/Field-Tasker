import type { ProjectActor } from '../../domain/entities/project.entity.js';
import {
  ProjectForbiddenError,
  ProjectNotFoundError,
} from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';

export class RotateProjectQrUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
  ): Promise<{ readonly projectId: string; readonly qrInviteCode: string }> {
    if (actor.role !== 'ADMIN') {
      throw new ProjectForbiddenError(
        'Solo un administrador puede gestionar códigos QR e invitaciones de cuadrilla.',
      );
    }

    const normalizedId = projectId.trim();
    const qrInviteCode =
      await this.projectsRepository.rotateQrInviteCodeInTenant(
        normalizedId,
        actor.tenantId,
        actor.email,
      );

    if (!qrInviteCode) {
      throw new ProjectNotFoundError(normalizedId);
    }

    return { projectId: normalizedId, qrInviteCode };
  }
}
