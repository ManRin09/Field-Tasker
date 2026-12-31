import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { EntitlementsService } from '../../../billing/application/services/entitlements.service.js';
import { AllowExpiredSubscription } from '../../../core/decorators/allow-expired-subscription.decorator.js';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Roles } from '../../../core/decorators/roles.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import type {
  PaginatedUsersResponseDto,
  UserResponseDto,
} from '../../application/dto/user.dto.js';
import { CreateUserUseCase } from '../../application/use-cases/create-user.use-case.js';
import { DeleteUserUseCase } from '../../application/use-cases/delete-user.use-case.js';
import { GetUserByIdUseCase } from '../../application/use-cases/get-user-by-id.use-case.js';
import { ListUsersUseCase } from '../../application/use-cases/list-users.use-case.js';
import { UpdateUserUseCase } from '../../application/use-cases/update-user.use-case.js';
import {
  ForbiddenUserActionError,
  InvalidUserUpdateError,
  SelfDeletionNotAllowedError,
  UserEmailAlreadyExistsError,
  UserNotFoundError,
} from '../../domain/errors/user-domain.errors.js';
import { CreateUserRequestDto } from '../dto/create-user-request.dto.js';
import { ListUsersQueryDto } from '../dto/list-users-query.dto.js';
import { UpdateUserRequestDto } from '../dto/update-user-request.dto.js';

@AllowExpiredSubscription()
@Roles(UserRole.ADMIN)
@Controller('users')
export class UsersController {
  constructor(
    private readonly createUserUseCase: CreateUserUseCase,
    private readonly listUsersUseCase: ListUsersUseCase,
    private readonly getUserByIdUseCase: GetUserByIdUseCase,
    private readonly updateUserUseCase: UpdateUserUseCase,
    private readonly deleteUserUseCase: DeleteUserUseCase,
    private readonly entitlementsService: EntitlementsService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createUser(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: CreateUserRequestDto,
  ): Promise<UserResponseDto> {
    try {
      if (
        body.role === UserRole.SUPERVISOR ||
        body.role === UserRole.TECH
      ) {
        await this.entitlementsService.assertCanAddMember(
          actor.tenantId,
          body.role,
        );
      }
      return await this.createUserUseCase.execute(
        actor,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Get()
  async listUsers(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListUsersQueryDto,
  ): Promise<PaginatedUsersResponseDto> {
    try {
      return await this.listUsersUseCase.execute(
        actor,
        query.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Get(':id')
  async getUserById(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<UserResponseDto> {
    try {
      return await this.getUserByIdUseCase.execute(actor, id);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Patch(':id')
  async updateUser(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: UpdateUserRequestDto,
  ): Promise<UserResponseDto> {
    try {
      return await this.updateUserUseCase.execute(
        actor,
        id,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Delete(':id')
  async deleteUser(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<UserResponseDto> {
    try {
      return await this.deleteUserUseCase.execute(actor, id);
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  private rethrowDomainError(error: unknown): never {
    if (error instanceof UserEmailAlreadyExistsError) {
      throw new ConflictException(error.message);
    }
    if (error instanceof UserNotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (
      error instanceof SelfDeletionNotAllowedError ||
      error instanceof ForbiddenUserActionError
    ) {
      throw new ForbiddenException(error.message);
    }
    if (error instanceof InvalidUserUpdateError) {
      throw new BadRequestException(error.message);
    }
    throw error;
  }
}
