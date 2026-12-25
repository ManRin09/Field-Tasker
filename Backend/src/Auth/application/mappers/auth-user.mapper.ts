import type { AuthUserEntity } from '../../domain/entities/auth-user.entity.js';
import type { AuthProfileResponseDto } from '../dto/auth.dto.js';

export class AuthUserMapper {
  static toProfile(user: AuthUserEntity): AuthProfileResponseDto {
    return {
      userId: user.id,
      tenantId: user.tenantId,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      tenant: {
        id: user.tenant.id,
        name: user.tenant.name,
        planCode: user.tenant.planCode,
        subscriptionStatus: user.tenant.subscriptionStatus,
      },
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }
}
