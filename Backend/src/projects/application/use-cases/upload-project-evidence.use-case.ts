import type {
  ProjectActor,
  ProjectEvidenceItem,
} from '../../domain/entities/project.entity.js';
import { ProjectNotFoundError } from '../../domain/errors/project-domain.errors.js';
import type { ProjectsRepositoryPort } from '../../domain/ports/projects.repository.port.js';
import type { UploadEvidenceInputDto } from '../dto/project.dto.js';

export class UploadProjectEvidenceUseCase {
  constructor(private readonly projectsRepository: ProjectsRepositoryPort) {}

  async execute(
    actor: ProjectActor,
    projectId: string,
    input: UploadEvidenceInputDto,
  ): Promise<ProjectEvidenceItem> {
    const normalizedId = projectId.trim();
    const created = await this.projectsRepository.addEvidenceInTenant(
      normalizedId,
      actor.tenantId,
      {
        title: input.title.trim(),
        fileName: input.fileName.trim(),
        mimeType: input.mimeType.trim(),
        sizeBytes: input.sizeBytes,
        taskId: input.taskId?.trim() || null,
        uploadedByName: actor.email,
      },
    );

    if (!created) {
      throw new ProjectNotFoundError(normalizedId);
    }

    return created;
  }
}
