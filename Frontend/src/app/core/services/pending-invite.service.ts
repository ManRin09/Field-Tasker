import { Injectable } from '@angular/core';

export const PENDING_INVITE_STORAGE_KEY = 'ft_pending_invite_code';

export function normalizeJoinCode(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return '';
  }

  let candidate = trimmed;
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/')) {
    try {
      const parsed = new URL(
        trimmed.startsWith('http')
          ? trimmed
          : `https://local.invalid${trimmed.startsWith('/') ? '' : '/'}${trimmed}`,
      );
      const queryCode =
        parsed.searchParams.get('code') ??
        parsed.searchParams.get('invite') ??
        parsed.searchParams.get('placa');
      if (queryCode?.trim()) {
        candidate = queryCode.trim();
      } else {
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (segments.length > 0) {
          candidate = decodeURIComponent(segments[segments.length - 1]).trim();
        }
      }
    } catch {
      // Fall back to trimmed input
    }
  }

  return candidate.replace(/[-\s]+/g, '').toUpperCase();
}

@Injectable({ providedIn: 'root' })
export class PendingInviteService {
  getCode(): string {
    try {
      if (typeof sessionStorage !== 'undefined') {
        return normalizeJoinCode(sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY));
      }
    } catch {
      // Ignore restricted storage environments
    }
    return '';
  }

  setCode(rawCode: string | null | undefined): string {
    const normalized = normalizeJoinCode(rawCode);
    try {
      if (typeof sessionStorage !== 'undefined') {
        if (normalized) {
          sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, normalized);
        } else {
          sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
        }
      }
    } catch {
      // Ignore restricted storage environments
    }
    return normalized;
  }

  clear(): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
      }
    } catch {
      // Ignore restricted storage environments
    }
  }
}
