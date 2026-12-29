import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  InvalidTaskStatusTransitionError,
  InviteEmailAlreadyRegisteredError,
  InviteTenantInactiveError,
  ProjectActaNotFoundError,
  ProjectForbiddenError,
  ProjectInviteNotFoundError,
  ProjectMemberNotFoundError,
  ProjectNotFoundError,
  ProjectTaskNotFoundError,
} from '../../domain/errors/project-domain.errors.js';

export function rethrowProjectDomainError(error: unknown): never {
  if (error instanceof InvalidTaskStatusTransitionError) {
    throw new BadRequestException(error.message);
  }
  if (error instanceof InviteEmailAlreadyRegisteredError) {
    throw new ConflictException(error.message);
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
    error instanceof ProjectMemberNotFoundError
  ) {
    throw new NotFoundException(error.message);
  }
  throw error;
}
