import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module.js';
import { CreateUserUseCase } from './application/use-cases/create-user.use-case.js';
import { DeleteUserUseCase } from './application/use-cases/delete-user.use-case.js';
import { GetUserByIdUseCase } from './application/use-cases/get-user-by-id.use-case.js';
import { ListUsersUseCase } from './application/use-cases/list-users.use-case.js';
import { UpdateUserUseCase } from './application/use-cases/update-user.use-case.js';
import {
  PASSWORD_HASHER_PORT,
  type PasswordHasherPort,
} from './domain/ports/password-hasher.port.js';
import {
  USERS_REPOSITORY_PORT,
  type UsersRepositoryPort,
} from './domain/ports/users.repository.port.js';
import { PrismaUsersRepository } from './infrastructure/persistence/prisma-users.repository.js';
import { BcryptPasswordHasherAdapter } from './infrastructure/security/bcrypt-password-hasher.adapter.js';
import { UsersController } from './presentation/controllers/users.controller.js';

@Module({
  imports: [BillingModule],
  controllers: [UsersController],
  providers: [
    {
      provide: USERS_REPOSITORY_PORT,
      useClass: PrismaUsersRepository,
    },
    {
      provide: PASSWORD_HASHER_PORT,
      useClass: BcryptPasswordHasherAdapter,
    },
    {
      provide: CreateUserUseCase,
      useFactory: (
        usersRepository: UsersRepositoryPort,
        passwordHasher: PasswordHasherPort,
      ) => new CreateUserUseCase(usersRepository, passwordHasher),
      inject: [USERS_REPOSITORY_PORT, PASSWORD_HASHER_PORT],
    },
    {
      provide: ListUsersUseCase,
      useFactory: (usersRepository: UsersRepositoryPort) =>
        new ListUsersUseCase(usersRepository),
      inject: [USERS_REPOSITORY_PORT],
    },
    {
      provide: GetUserByIdUseCase,
      useFactory: (usersRepository: UsersRepositoryPort) =>
        new GetUserByIdUseCase(usersRepository),
      inject: [USERS_REPOSITORY_PORT],
    },
    {
      provide: UpdateUserUseCase,
      useFactory: (
        usersRepository: UsersRepositoryPort,
        passwordHasher: PasswordHasherPort,
      ) => new UpdateUserUseCase(usersRepository, passwordHasher),
      inject: [USERS_REPOSITORY_PORT, PASSWORD_HASHER_PORT],
    },
    {
      provide: DeleteUserUseCase,
      useFactory: (usersRepository: UsersRepositoryPort) =>
        new DeleteUserUseCase(usersRepository),
      inject: [USERS_REPOSITORY_PORT],
    },
  ],
  exports: [
    CreateUserUseCase,
    ListUsersUseCase,
    GetUserByIdUseCase,
    UpdateUserUseCase,
    DeleteUserUseCase,
  ],
})
export class UsersModule {}
