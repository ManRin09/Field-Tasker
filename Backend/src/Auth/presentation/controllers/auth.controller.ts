import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Patch,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AllowExpiredSubscription } from '../../../core/decorators/allow-expired-subscription.decorator.js';
import { CurrentUser } from '../../../core/decorators/current-user.decorator.js';
import { Public } from '../../../core/decorators/public.decorator.js';
import type { AuthenticatedUser } from '../../../core/types/authenticated-user.type.js';
import type {
  AuthProfileResponseDto,
  ChangePasswordResponseDto,
  LoginResponseDto,
} from '../../application/dto/auth.dto.js';
import { ChangePasswordUseCase } from '../../application/use-cases/change-password.use-case.js';
import { GetProfileUseCase } from '../../application/use-cases/get-profile.use-case.js';
import { LoginUseCase } from '../../application/use-cases/login.use-case.js';
import {
  AccountInactiveError,
  AuthConfigurationError,
  AuthUserNotFoundError,
  InvalidCredentialsError,
  InvalidCurrentPasswordError,
  PasswordReuseNotAllowedError,
  TenantInactiveError,
} from '../../domain/errors/auth-domain.errors.js';
import {
  AUTH_SESSION_COOKIE_NAME,
  buildAuthCookieOptions,
  buildClearAuthCookieOptions,
} from '../../infrastructure/security/auth-cookie.util.js';
import { JwtTokenStrategy } from '../../infrastructure/security/jwt-token.strategy.js';
import { ChangePasswordRequestDto } from '../dto/change-password-request.dto.js';
import { LoginRequestDto } from '../dto/login-request.dto.js';

@AllowExpiredSubscription()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginUseCase: LoginUseCase,
    private readonly getProfileUseCase: GetProfileUseCase,
    private readonly changePasswordUseCase: ChangePasswordUseCase,
    private readonly jwtTokenStrategy: JwtTokenStrategy,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: LoginRequestDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponseDto> {
    try {
      const result = await this.loginUseCase.execute(body.toApplicationDto());
      res.cookie(
        AUTH_SESSION_COOKIE_NAME,
        result.accessToken,
        buildAuthCookieOptions(result.expiresIn, req),
      );
      return result;
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): { readonly loggedOut: true } {
    res.clearCookie(
      AUTH_SESSION_COOKIE_NAME,
      buildClearAuthCookieOptions(req),
    );
    return { loggedOut: true };
  }

  @Get('me')
  async getProfile(
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<AuthProfileResponseDto & { readonly accessToken: string }> {
    try {
      const profile = await this.getProfileUseCase.execute(actor);
      const signed = this.jwtTokenStrategy.signAccessToken({
        sub: profile.userId,
        email: profile.email,
        tenantId: profile.tenantId,
        role: profile.role,
      });
      return {
        ...profile,
        accessToken: signed.accessToken,
      };
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  @Patch('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() body: ChangePasswordRequestDto,
  ): Promise<ChangePasswordResponseDto> {
    try {
      return await this.changePasswordUseCase.execute(
        actor,
        body.toApplicationDto(),
      );
    } catch (error) {
      this.rethrowDomainError(error);
    }
  }

  private rethrowDomainError(error: unknown): never {
    if (error instanceof InvalidCredentialsError) {
      throw new UnauthorizedException(error.message);
    }
    if (
      error instanceof AccountInactiveError ||
      error instanceof TenantInactiveError
    ) {
      throw new ForbiddenException(error.message);
    }
    if (error instanceof AuthUserNotFoundError) {
      throw new NotFoundException(error.message);
    }
    if (
      error instanceof InvalidCurrentPasswordError ||
      error instanceof PasswordReuseNotAllowedError
    ) {
      throw new BadRequestException(error.message);
    }
    if (error instanceof AuthConfigurationError) {
      throw new ServiceUnavailableException(error.message);
    }
    throw error;
  }
}
