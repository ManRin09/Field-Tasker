import type { ProjectActor } from '../../domain/entities/project.entity.js';
import { ProjectForbiddenError } from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import {
  type CreateProjectInputDto,
  mapProjectDetail,
  type ProjectDetailDto,
} from '../dto/project.dto.js';

export class CreateProjectUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    input: CreateProjectInputDto,
  ): Promise<ProjectDetailDto> {
    if (actor.role !== 'ADMIN') {
      throw new ProjectForbiddenError(
        'Solo un administrador puede crear proyectos.',
      );
    }

    const created = await this.projectsRepository.createInTenant({
      tenantId: actor.tenantId,
      name: input.name.trim(),
      clientName: input.clientName.trim(),
      description: input.description?.trim() ?? '',
      location: {
        address: input.address?.trim() ?? '',
        city: input.city?.trim() ?? 'Bogotá',
        country: input.country?.trim() ?? 'Colombia',
        latitude: null,
        longitude: null,
        referenceNotes: input.referenceNotes?.trim() ?? '',
      },
      actorName: actor.email,
    });

    return mapProjectDetail(created, actor.role);
  }
}
