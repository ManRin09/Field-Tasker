import {
  AccountInactiveError,
  InvalidCredentialsError,
  TenantInactiveError,
} from '../../domain/errors/auth-domain.errors.js';
import type { AuthRepositoryPort } from '../../domain/ports/auth-repository.port.js';
import type { AuthPasswordHasherPort } from '../../domain/ports/password-hasher.port.js';
import type { TokenProviderPort } from '../../domain/ports/token-provider.port.js';
import type { LoginInputDto, LoginResponseDto } from '../dto/auth.dto.js';
import { AuthUserMapper } from '../mappers/auth-user.mapper.js';

export class LoginUseCase {
  constructor(
    private readonly authRepository: AuthRepositoryPort,
    private readonly passwordHasher: AuthPasswordHasherPort,
    private readonly tokenProvider: TokenProviderPort,
  ) {}

  async execute(input: LoginInputDto): Promise<LoginResponseDto> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user =
      await this.authRepository.findByEmailWithTenant(normalizedEmail);

    if (!user) {
      throw new InvalidCredentialsError();
    }

    const passwordMatches = await this.passwordHasher.compare(
      input.password,
      user.passwordHash,
    );
    if (!passwordMatches) {
      throw new InvalidCredentialsError();
    }

    if (!user.isActive) {
      throw new AccountInactiveError();
    }

    if (!user.tenant.isActive) {
      throw new TenantInactiveError();
    }

    const signedToken = this.tokenProvider.signAccessToken({
      sub: user.id,
      email: user.email,
      tenantId: user.tenantId,
      role: user.role,
    });

    return {
      accessToken: signedToken.accessToken,
      tokenType: signedToken.tokenType,
      expiresIn: signedToken.expiresIn,
      user: AuthUserMapper.toProfile(user),
    };
  }
}
