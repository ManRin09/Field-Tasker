import { createHash, randomBytes } from 'node:crypto';

/**
 * Unambiguous uppercase alphanumeric alphabet (excludes 0, O, 1, I, L).
 */
const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const DEFAULT_FRONTEND_URL = 'https://fieldtasker.app';
const DEFAULT_PREFIX = 'FT';

function sanitizePrefix(prefix?: string): string {
  const cleaned = (prefix ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned.length > 0 ? cleaned : DEFAULT_PREFIX;
}

/**
 * Generates a cryptographically secure, human-readable invite code using
 * `crypto.randomBytes` with rejection sampling to eliminate modulo bias.
 * Example output: `FT-7K9M-2Q4P`
 */
export function generateInviteCode(prefix?: string): string {
  const safePrefix = sanitizePrefix(prefix);
  const alphabetLen = INVITE_ALPHABET.length;
  const maxUnbiased = Math.floor(256 / alphabetLen) * alphabetLen;
  const chars: string[] = [];

  while (chars.length < 8) {
    const bytes = randomBytes(16);
    for (const byte of bytes) {
      if (chars.length >= 8) {
        break;
      }
      if (byte >= maxUnbiased) {
        continue;
      }
      chars.push(INVITE_ALPHABET[byte % alphabetLen]);
    }
  }

  return `${safePrefix}-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

export function hashInviteCode(code: string): string {
  return createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
}

export function normalizeInviteCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('/')) {
    try {
      const parsed = new URL(
        trimmed.startsWith('http') ? trimmed : `https://local.invalid${trimmed.startsWith('/') ? '' : '/'}${trimmed}`,
      );
      const queryCode = parsed.searchParams.get('code');
      if (queryCode && queryCode.trim().length > 0) {
        return queryCode.trim().toUpperCase();
      }
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (segments.length > 0) {
        return decodeURIComponent(segments[segments.length - 1])
          .trim()
          .toUpperCase();
      }
    } catch {
      // Fallback to raw trimmed string
    }
  }

  return trimmed.toUpperCase();
}

export function resolveFrontendBaseUrl(): string {
  const raw = process.env['FRONTEND_URL']?.trim();
  if (!raw) {
    return DEFAULT_FRONTEND_URL;
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_FRONTEND_URL;
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return DEFAULT_FRONTEND_URL;
  }
}

export function buildInviteJoinUrl(code: string): string {
  const baseUrl = resolveFrontendBaseUrl().replace(/\/+$/, '');
  return `${baseUrl}/join?code=${encodeURIComponent(code.trim().toUpperCase())}`;
}
