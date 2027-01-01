import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  InvalidStorageSettingsError,
  PerFileSizeLimitExceededError,
  PhotoFormatNotAllowedError,
  TechnicalUploadSafetyLimitError,
  TenantStorageQuotaExceededError,
} from '../../../storage/domain/errors/storage-domain.errors.js';
import {
  DuplicateClientGeneratedIdError,
  InvalidProjectSettingsError,
  InvalidTaskAssigneeError,
  InvalidTaskStatusTransitionError,
  InviteEmailAlreadyRegisteredError,
  InviteTenantInactiveError,
  ProjectActaNotFoundError,
  ProjectForbiddenError,
  ProjectInviteNotFoundError,
  ProjectMemberNotFoundError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
  TaskFormValidationError,
  TaskStorageQuotaExceededError,
  TaskSubmissionFileNotFoundError,
} from '../../domain/errors/project-domain.errors.js';

export function rethrowProjectDomainError(error: unknown): never {
  if (
    error instanceof InvalidTaskStatusTransitionError ||
    error instanceof InvalidProjectSettingsError ||
    error instanceof TaskFormValidationError ||
    error instanceof InvalidTaskAssigneeError ||
    error instanceof InvalidStorageSettingsError ||
    error instanceof PerFileSizeLimitExceededError ||
    error instanceof PhotoFormatNotAllowedError ||
    error instanceof TechnicalUploadSafetyLimitError
  ) {
    throw new BadRequestException(error.message);
  }
  if (
    error instanceof InviteEmailAlreadyRegisteredError ||
    error instanceof DuplicateClientGeneratedIdError
  ) {
    throw new ConflictException(error.message);
  }
  if (
    error instanceof TaskStorageQuotaExceededError ||
    error instanceof TenantStorageQuotaExceededError
  ) {
    throw new ForbiddenException({
      code: 'STORAGE_QUOTA_EXCEEDED',
      message: error.message,
    });
  }
  if (
    error instanceof ProjectForbiddenError ||
    error instanceof InviteTenantInactiveError
  ) {
    throw new ForbiddenException(error.message);
  }
  if (
    error instanceof ProjectNotFoundError ||
    error instanceof ProjectTaskNotFoundError ||
    error instanceof ProjectActaNotFoundError ||
    error instanceof ProjectInviteNotFoundError ||
    error instanceof ProjectMemberNotFoundError ||
    error instanceof TaskSubmissionFileNotFoundError
  ) {
    throw new NotFoundException(error.message);
  }
  throw error;
}
