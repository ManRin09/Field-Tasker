import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AllowExpiredSubscription } from '../../../core/decorators/allow-expired-subscription.decorator.js';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import { StorageSettingsService } from '../../application/services/storage-settings.service.js';
import type { StorageSettingsOverview } from '../../domain/entities/storage-settings.entity.js';
import { InvalidStorageSettingsError } from '../../domain/errors/storage-domain.errors.js';
import { UpdateStorageSettingsRequestDto } from '../dto/storage-settings-requests.dto.js';

@AllowExpiredSubscription()
@Controller(['storage', 'api/storage'])
export class StorageSettingsController {
  constructor(
    private readonly storageSettingsService: StorageSettingsService,
  ) {}

  @Roles(UserRole.ADMIN)
  @Get('settings')
  async getSettings(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<StorageSettingsOverview> {
    return this.storageSettingsService.getOverview(actor.tenantId);
  }

  @Roles(UserRole.ADMIN)
  @Patch('settings')
  async updateSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: UpdateStorageSettingsRequestDto,
  ): Promise<StorageSettingsOverview> {
    try {
      return await this.storageSettingsService.updateSettings(
        actor.tenantId,
        body.toApplicationDto(),
      );
    } catch (error) {
      if (error instanceof InvalidStorageSettingsError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }
}
