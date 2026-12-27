import { createHash, randomBytes } from 'node:crypto';

/**
 * Unambiguous uppercase alphanumeric alphabet (excludes 0, O, 1, I, L).
 */
const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const DEFAULT_DEV_FRONTEND_URL = 'http://localhost:4200';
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
 * Generates a cryptographically secure, human-readable invite code WITHOUT hyphens
 * using `crypto.randomBytes` with rejection sampling to eliminate modulo bias.
 * Example output: `FT7K9M2Q4P`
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

  return `${safePrefix}${chars.join('')}`;
}

export function normalizeInviteCode(raw: string): string {
  const trimmed = raw.trim();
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
      if (queryCode && queryCode.trim().length > 0) {
        candidate = queryCode.trim();
      } else {
        const segments = parsed.pathname.split('/').filter(Boolean);
        if (segments.length > 0) {
          candidate = decodeURIComponent(segments[segments.length - 1]).trim();
        }
      }
    } catch {
      // Fallback to raw trimmed string
    }
  }

  return candidate.replace(/[-\s]+/g, '').toUpperCase();
}

export function hashInviteCode(code: string): string {
  return createHash('sha256').update(normalizeInviteCode(code)).digest('hex');
}

export function resolveFrontendBaseUrl(): string {
  const candidates = [
    ...(process.env['FRONTEND_URL'] ?? '').split(','),
    ...(process.env['APP_URL'] ?? '').split(','),
    ...(process.env['APP_FRONTEND_URL'] ?? '').split(','),
  ]
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  for (const candidate of candidates) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const cleanPath = parsed.pathname.replace(/\/+$/, '');
        return `${parsed.origin}${cleanPath}`;
      }
    } catch {
      // Skip malformed URL candidates
    }
  }

  return DEFAULT_DEV_FRONTEND_URL;
}

export function buildInviteJoinUrl(code: string): string {
  const baseUrl = resolveFrontendBaseUrl().replace(/\/+$/, '');
  const cleanCode = normalizeInviteCode(code);
  return `${baseUrl}/join?code=${encodeURIComponent(cleanCode)}`;
}
