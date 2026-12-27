import {
  isTechAssignedToProject,
  type ProjectActor,
} from '../../domain/entities/project.entity.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import {
  type ListProjectsInputDto,
  mapProjectSummary,
  type ProjectSummaryDto,
} from '../dto/project.dto.js';

export class ListProjectsUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    filters?: ListProjectsInputDto,
  ): Promise<readonly ProjectSummaryDto[]> {
    const records = await this.projectsRepository.listByTenant(
      actor.tenantId,
      filters,
    );
    const visibleRecords =
      actor.role === 'TECH'
        ? records.filter((record) =>
            isTechAssignedToProject(record, actor.userId),
          )
        : records;
    return visibleRecords.map(mapProjectSummary);
  }
}
