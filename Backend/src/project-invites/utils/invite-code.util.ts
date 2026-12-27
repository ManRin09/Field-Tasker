import { createHash, randomBytes } from 'node:crypto';

/**
 * Unambiguous uppercase alphanumeric alphabet (excludes 0, O, 1, I, L).
 */
const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const DEFAULT_PUBLIC_FRONTEND_URL = 'https://fieldtasker.onrender.com';
const DEFAULT_PREFIX = 'FT';

const DISALLOWED_LOCAL_HOSTS: ReadonlySet<string> = new Set([
  'localhost',
  '0.0.0.0',
  '::1',
  '127.0.0.1',
]);

function stripWrappingQuotes(value: string): string {
  return value.trim().replace(/^["']|["']$/g, '').trim();
}

function isLocalOrDisallowedHostname(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    return true;
  }
  if (
    DISALLOWED_LOCAL_HOSTS.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.localdomain') ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
    !host.includes('.')
  ) {
    return true;
  }
  return false;
}

function sanitizePublicBaseUrl(raw: string): string | null {
  const cleaned = stripWrappingQuotes(raw);
  if (!cleaned || /\s/.test(cleaned)) {
    return null;
  }

  try {
    const parsed = new URL(cleaned);
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      isLocalOrDisallowedHostname(parsed.hostname)
    ) {
      return null;
    }

    const collapsedPath = parsed.pathname.replace(/\/{2,}/g, '/');
    const cleanPath = collapsedPath.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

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
  ];

  for (const candidate of candidates) {
    const sanitized = sanitizePublicBaseUrl(candidate);
    if (sanitized) {
      return sanitized;
    }
  }

  return DEFAULT_PUBLIC_FRONTEND_URL;
}

export function buildInviteJoinUrl(code: string): string {
  const baseUrl = resolveFrontendBaseUrl().replace(/\/+$/, '');
  const cleanCode = normalizeInviteCode(code);
  return `${baseUrl}/join?code=${encodeURIComponent(cleanCode)}`;
}
