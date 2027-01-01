import type { UserEntity } from '../../domain/entities/user.entity.js';
import type { UserResponseDto } from '../dto/user.dto.js';

export class UserMapper {
  static toResponse(user: UserEntity): UserResponseDto {
    return {
      id: user.id,
      tenantId: user.tenantId,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      isActive: user.isActive,
      assignedProjects: user.assignedProjects.map((project) => ({
        id: project.id,
        code: project.code,
        name: project.name,
        isActive: project.isActive ?? true,
      })),
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };
  }
}
