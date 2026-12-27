import type { UserRole } from '@prisma/client';

const ROLE_ALIAS_MAP: Readonly<Record<string, UserRole>> = {
  ADMIN: 'ADMIN',
  ADMINISTRADOR: 'ADMIN',
  ADMINISTRATOR: 'ADMIN',
  SUPERVISOR: 'SUPERVISOR',
  TECH: 'TECH',
  TECHNICIAN: 'TECH',
  TECNICO: 'TECH',
};

export function normalizeUserRole(rawRole: unknown): UserRole | null {
  if (typeof rawRole !== 'string') {
    return null;
  }

  const normalized = rawRole
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();

  return ROLE_ALIAS_MAP[normalized] ?? null;
}
