import type { CookieOptions, Request } from 'express';

export const AUTH_SESSION_COOKIE_NAME = 'fieldtasker_session';

const DEFAULT_COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8h

export function parseCookieHeader(
  cookieHeader: string | undefined,
  cookieName: string,
): string | null {
  if (!cookieHeader || !cookieName) {
    return null;
  }

  const pairs = cookieHeader.split(';');
  for (const rawPair of pairs) {
    const separatorIndex = rawPair.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const name = rawPair.slice(0, separatorIndex).trim();
    if (name !== cookieName) {
      continue;
    }

    const rawValue = rawPair.slice(separatorIndex + 1).trim();
    if (!rawValue) {
      return null;
    }

    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}

export function parseExpiresInToMs(
  expiresIn: string | undefined,
  fallbackMs: number = DEFAULT_COOKIE_MAX_AGE_MS,
): number {
  if (!expiresIn) {
    return fallbackMs;
  }

  const trimmed = expiresIn.trim().toLowerCase();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return seconds > 0 ? seconds * 1000 : fallbackMs;
  }

  const match = /^(\d+)\s*([smhd])$/.exec(trimmed);
  if (!match) {
    return fallbackMs;
  }

  const amount = Number(match[1]);
  const unit = match[2];
  if (!Number.isFinite(amount) || amount <= 0) {
    return fallbackMs;
  }

  switch (unit) {
    case 's':
      return amount * 1000;
    case 'm':
      return amount * 60 * 1000;
    case 'h':
      return amount * 60 * 60 * 1000;
    case 'd':
      return amount * 24 * 60 * 60 * 1000;
    default:
      return fallbackMs;
  }
}

export function isSecureCookieContext(req?: Request): boolean {
  const explicit = process.env['COOKIE_SECURE']?.trim().toLowerCase();
  if (explicit === 'true') {
    return true;
  }
  if (explicit === 'false') {
    return false;
  }

  if (process.env['NODE_ENV'] === 'production') {
    return true;
  }

  const forwardedProto = req?.header?.('x-forwarded-proto')?.toLowerCase() ?? '';
  if (req?.secure || forwardedProto.split(',').some((p) => p.trim() === 'https')) {
    return true;
  }

  return false;
}

export function buildAuthCookieOptions(
  expiresIn?: string,
  req?: Request,
): CookieOptions {
  const secure = isSecureCookieContext(req);
  const domain = process.env['COOKIE_DOMAIN']?.trim();

  return {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: parseExpiresInToMs(expiresIn),
    ...(domain ? { domain } : {}),
  };
}

export function buildClearAuthCookieOptions(req?: Request): CookieOptions {
  const secure = isSecureCookieContext(req);
  const domain = process.env['COOKIE_DOMAIN']?.trim();

  return {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    ...(domain ? { domain } : {}),
  };
}
