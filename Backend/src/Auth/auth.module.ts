import { Module } from '@nestjs/common';
import { ChangePasswordUseCase } from './application/use-cases/change-password.use-case.js';
import { GetProfileUseCase } from './application/use-cases/get-profile.use-case.js';
import { LoginUseCase } from './application/use-cases/login.use-case.js';
import {
  AUTH_REPOSITORY_PORT,
  type AuthRepositoryPort,
} from './domain/ports/auth-repository.port.js';
import {
  AUTH_PASSWORD_HASHER_PORT,
  type AuthPasswordHasherPort,
} from './domain/ports/password-hasher.port.js';
import {
  TOKEN_PROVIDER_PORT,
  type TokenProviderPort,
} from './domain/ports/token-provider.port.js';
import { PrismaAuthRepository } from './infrastructure/persistence/prisma-auth.repository.js';
import { BcryptAuthPasswordHasherAdapter } from './infrastructure/security/bcrypt-auth-password-hasher.adapter.js';
import { JwtTokenStrategy } from './infrastructure/security/jwt-token.strategy.js';
import { AuthController } from './presentation/controllers/auth.controller.js';

@Module({
  controllers: [AuthController],
  providers: [
    JwtTokenStrategy,
    {
      provide: AUTH_REPOSITORY_PORT,
      useClass: PrismaAuthRepository,
    },
    {
      provide: AUTH_PASSWORD_HASHER_PORT,
      useClass: BcryptAuthPasswordHasherAdapter,
    },
    {
      provide: TOKEN_PROVIDER_PORT,
      useExisting: JwtTokenStrategy,
    },
    {
      provide: LoginUseCase,
      useFactory: (
        authRepository: AuthRepositoryPort,
        passwordHasher: AuthPasswordHasherPort,
        tokenProvider: TokenProviderPort,
      ) => new LoginUseCase(authRepository, passwordHasher, tokenProvider),
      inject: [
        AUTH_REPOSITORY_PORT,
        AUTH_PASSWORD_HASHER_PORT,
        TOKEN_PROVIDER_PORT,
      ],
    },
    {
      provide: GetProfileUseCase,
      useFactory: (authRepository: AuthRepositoryPort) =>
        new GetProfileUseCase(authRepository),
      inject: [AUTH_REPOSITORY_PORT],
    },
    {
      provide: ChangePasswordUseCase,
      useFactory: (
        authRepository: AuthRepositoryPort,
        passwordHasher: AuthPasswordHasherPort,
      ) => new ChangePasswordUseCase(authRepository, passwordHasher),
      inject: [AUTH_REPOSITORY_PORT, AUTH_PASSWORD_HASHER_PORT],
    },
  ],
  exports: [
    JwtTokenStrategy,
    TOKEN_PROVIDER_PORT,
    LoginUseCase,
    GetProfileUseCase,
    ChangePasswordUseCase,
  ],
})
export class AuthModule {}
