import type { ProjectActor } from '../../domain/entities/project.entity.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import {
  mapProjectSummary,
  type ProjectSummaryDto,
} from '../dto/project.dto.js';

export class ListProjectsUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(actor: ProjectActor): Promise<readonly ProjectSummaryDto[]> {
    const records = await this.projectsRepository.listByTenant(actor.tenantId);
    return records.map(mapProjectSummary);
  }
}
