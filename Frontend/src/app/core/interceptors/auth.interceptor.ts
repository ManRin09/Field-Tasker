import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { API_BASE_URL } from '../config/api.config';
import { AuthService } from '../services/auth.service';

const NO_CREDENTIALS_PUBLIC_PATHS = [
  '/billing/checkout-intents',
  '/billing/webhooks/wompi',
  '/webhooks/wompi',
  '/projects/invites',
] as const;

const NO_BEARER_AUTH_PATHS = ['/auth/login', '/auth/logout'] as const;

function extractPathIfInternal(requestUrl: string, apiBaseUrl: string): string | null {
  if (/^https?:\/\//i.test(requestUrl)) {
    try {
      const targetUrl = new URL(requestUrl);
      const apiOrigin = new URL(apiBaseUrl).origin;
      const appOrigin = typeof window !== 'undefined' ? window.location.origin : null;

      if (targetUrl.origin !== apiOrigin && targetUrl.origin !== appOrigin) {
        return null;
      }

      return targetUrl.pathname;
    } catch {
      return null;
    }
  }

  const queryIndex = requestUrl.indexOf('?');
  const pathOnly = queryIndex >= 0 ? requestUrl.slice(0, queryIndex) : requestUrl;
  return pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`;
}

function matchesAnyPath(pathname: string, prefixes: readonly string[]): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return prefixes.some(
    (prefix) =>
      normalized === prefix ||
      normalized.startsWith(`${prefix}/`) ||
      normalized === `/api${prefix}` ||
      normalized.startsWith(`/api${prefix}/`),
  );
}

/**
 * Attaches both the HttpOnly session cookie (`withCredentials: true`) and the in-memory
 * `Authorization: Bearer <jwt>` header on protected internal API requests, while never
 * sending credentials to external third-party URLs or public checkout/invite endpoints.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const apiBaseUrl = inject(API_BASE_URL);
  const internalPath = extractPathIfInternal(req.url, apiBaseUrl);

  if (!internalPath || matchesAnyPath(internalPath, NO_CREDENTIALS_PUBLIC_PATHS)) {
    return next(req);
  }

  const authService = inject(AuthService);
  const accessToken = matchesAnyPath(internalPath, NO_BEARER_AUTH_PATHS)
    ? null
    : authService.getAccessToken();

  const shouldAttachBearer = Boolean(accessToken && !req.headers.has('Authorization'));

  if (!shouldAttachBearer && req.withCredentials) {
    return next(req);
  }

  return next(
    req.clone({
      withCredentials: true,
      ...(shouldAttachBearer
        ? {
            setHeaders: {
              Authorization: `Bearer ${accessToken}`,
            },
          }
        : {}),
    }),
  );
};
