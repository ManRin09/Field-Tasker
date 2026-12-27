import { Module, forwardRef } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { ProjectInvitesController } from './controllers/project-invites.controller.js';
import { QrPlanGuard } from './guards/qr-plan.guard.js';
import {
  PROJECT_INVITES_REPOSITORY,
  PrismaProjectInvitesRepository,
} from './repositories/project-invites.repository.js';
import { ProjectInvitesService } from './services/project-invites.service.js';
import { QrCodeService } from './services/qr-code.service.js';

@Module({
  imports: [forwardRef(() => BillingModule)],
  controllers: [ProjectInvitesController],
  providers: [
    {
      provide: PROJECT_INVITES_REPOSITORY,
      useClass: PrismaProjectInvitesRepository,
    },
    QrCodeService,
    QrPlanGuard,
    ProjectInvitesService,
  ],
  exports: [ProjectInvitesService, QrCodeService],
})
export class ProjectInvitesModule {}
