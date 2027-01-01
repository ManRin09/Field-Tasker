import { Module, forwardRef } from '@nestjs/common';
import { ActasDocumentsModule } from '../actas-documents/actas-documents.module.js';
import { ActasDocumentsService } from '../actas-documents/application/services/actas-documents.service.js';
import { LocalFileStorageService } from '../actas-documents/infrastructure/storage/local-file-storage.service.js';
import { AuthModule } from '../Auth/auth.module.js';
import { BillingModule } from '../billing/billing.module.js';
import { EntitlementsService } from '../billing/application/services/entitlements.service.js';
import { ProjectInvitesModule } from '../project-invites/project-invites.module.js';
import { FileCompressionService } from '../storage/application/services/file-compression.service.js';
import { StorageSettingsService } from '../storage/application/services/storage-settings.service.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../storage/domain/ports/object-storage.port.js';
import { StorageModule } from '../storage/storage.module.js';
import { CreateProjectTaskUseCase } from './application/use-cases/create-project-task.use-case.js';
import { CreateProjectUseCase } from './application/use-cases/create-project.use-case.js';
import { DeleteProjectTaskUseCase } from './application/use-cases/delete-project-task.use-case.js';
import { DeleteProjectUseCase } from './application/use-cases/delete-project.use-case.js';
import { GetProjectDetailUseCase } from './application/use-cases/get-project-detail.use-case.js';
import { GetProjectSettingsUseCase } from './application/use-cases/get-project-settings.use-case.js';
import { GetSubmissionFileUseCase } from './application/use-cases/get-submission-file.use-case.js';
import { GetTaskDetailUseCase } from './application/use-cases/get-task-detail.use-case.js';
import { JoinProjectByInviteUseCase } from './application/use-cases/join-project-by-invite.use-case.js';
import { ListProjectsUseCase } from './application/use-cases/list-projects.use-case.js';
import { ListTaskSubmissionsUseCase } from './application/use-cases/list-task-submissions.use-case.js';
import { ListTasksUseCase } from './application/use-cases/list-tasks.use-case.js';
import { ManageProjectLocationsUseCase } from './application/use-cases/manage-project-locations.use-case.js';
import { ManageProjectMembersUseCase } from './application/use-cases/manage-project-members.use-case.js';
import { RotateProjectQrUseCase } from './application/use-cases/rotate-project-qr.use-case.js';
import { SubmitTaskEvidenceUseCase } from './application/use-cases/submit-task-evidence.use-case.js';
import { SubmitTaskFormResponseUseCase } from './application/use-cases/submit-task-form-response.use-case.js';
import { UpdateProjectTaskUseCase } from './application/use-cases/update-project-task.use-case.js';
import { UpdateProjectUseCase } from './application/use-cases/update-project.use-case.js';
import { UpdateTaskStatusUseCase } from './application/use-cases/update-task-status.use-case.js';
import { UploadProjectEvidenceUseCase } from './application/use-cases/upload-project-evidence.use-case.js';
import {
  PROJECTS_REPOSITORY_PORT,
  type ProjectsRepositoryPort,
} from './domain/ports/projects.repository.port.js';
import { PrismaProjectsRepository } from './infrastructure/persistence/prisma-projects.repository.js';
import { ProjectsController } from './presentation/controllers/projects.controller.js';
import { TasksController } from './presentation/controllers/tasks.controller.js';

@Module({
  imports: [
    AuthModule,
    StorageModule,
    ActasDocumentsModule,
    forwardRef(() => BillingModule),
    forwardRef(() => ProjectInvitesModule),
  ],
  controllers: [ProjectsController, TasksController],
  providers: [
    {
      provide: PROJECTS_REPOSITORY_PORT,
      useClass: PrismaProjectsRepository,
    },
    {
      provide: ListProjectsUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new ListProjectsUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: GetProjectDetailUseCase,
      useFactory: (
        repo: ProjectsRepositoryPort,
        storageSettingsService: StorageSettingsService,
      ) => new GetProjectDetailUseCase(repo, storageSettingsService),
      inject: [PROJECTS_REPOSITORY_PORT, StorageSettingsService],
    },
    {
      provide: CreateProjectUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new CreateProjectUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: UpdateProjectUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new UpdateProjectUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: DeleteProjectUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new DeleteProjectUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: CreateProjectTaskUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new CreateProjectTaskUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: UpdateTaskStatusUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new UpdateTaskStatusUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: ListTasksUseCase,
      useFactory: (repo: ProjectsRepositoryPort) => new ListTasksUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: GetTaskDetailUseCase,
      useFactory: (
        repo: ProjectsRepositoryPort,
        storageSettingsService: StorageSettingsService,
      ) => new GetTaskDetailUseCase(repo, storageSettingsService),
      inject: [PROJECTS_REPOSITORY_PORT, StorageSettingsService],
    },
    {
      provide: UpdateProjectTaskUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new UpdateProjectTaskUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: SubmitTaskEvidenceUseCase,
      useFactory: (
        repo: ProjectsRepositoryPort,
        localStorage: LocalFileStorageService,
        storageSettingsService: StorageSettingsService,
        fileCompressionService: FileCompressionService,
        objectStorage: ObjectStoragePort,
      ) =>
        new SubmitTaskEvidenceUseCase(
          repo,
          localStorage,
          storageSettingsService,
          fileCompressionService,
          objectStorage,
        ),
      inject: [
        PROJECTS_REPOSITORY_PORT,
        LocalFileStorageService,
        StorageSettingsService,
        FileCompressionService,
        OBJECT_STORAGE_PORT,
      ],
    },
    {
      provide: ListTaskSubmissionsUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new ListTaskSubmissionsUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: GetSubmissionFileUseCase,
      useFactory: (
        repo: ProjectsRepositoryPort,
        localStorage: LocalFileStorageService,
        objectStorage: ObjectStoragePort,
      ) => new GetSubmissionFileUseCase(repo, localStorage, objectStorage),
      inject: [
        PROJECTS_REPOSITORY_PORT,
        LocalFileStorageService,
        OBJECT_STORAGE_PORT,
      ],
    },
    {
      provide: SubmitTaskFormResponseUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new SubmitTaskFormResponseUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: DeleteProjectTaskUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new DeleteProjectTaskUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: UploadProjectEvidenceUseCase,
      useFactory: (
        repo: ProjectsRepositoryPort,
        actasDocumentsService: ActasDocumentsService,
      ) =>
        new UploadProjectEvidenceUseCase(repo, async (input) => {
          await actasDocumentsService.registerTaskEvidenceFile(input);
        }),
      inject: [PROJECTS_REPOSITORY_PORT, ActasDocumentsService],
    },
    {
      provide: RotateProjectQrUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new RotateProjectQrUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: ManageProjectMembersUseCase,
      useFactory: (
        repo: ProjectsRepositoryPort,
        entitlementsService: EntitlementsService,
      ) =>
        new ManageProjectMembersUseCase(repo, (tenantId, role, projectId) =>
          entitlementsService.assertCanAddMember(tenantId, role, projectId),
        ),
      inject: [PROJECTS_REPOSITORY_PORT, EntitlementsService],
    },
    {
      provide: GetProjectSettingsUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new GetProjectSettingsUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: ManageProjectLocationsUseCase,
      useFactory: (repo: ProjectsRepositoryPort) =>
        new ManageProjectLocationsUseCase(repo),
      inject: [PROJECTS_REPOSITORY_PORT],
    },
    {
      provide: JoinProjectByInviteUseCase,
      useFactory: (
        repo: ProjectsRepositoryPort,
        entitlementsService: EntitlementsService,
      ) =>
        new JoinProjectByInviteUseCase(repo, (tenantId, role, projectId) =>
          entitlementsService.assertCanAddMember(tenantId, role, projectId),
        ),
      inject: [PROJECTS_REPOSITORY_PORT, EntitlementsService],
    },
  ],
  exports: [
    PROJECTS_REPOSITORY_PORT,
    ListProjectsUseCase,
    GetProjectDetailUseCase,
    JoinProjectByInviteUseCase,
  ],
})
export class ProjectsModule {}
