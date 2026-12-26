import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { API_BASE_URL } from '../config/api.config';

const NO_CREDENTIALS_PUBLIC_PATHS = [
  '/billing/checkout-intents',
  '/billing/webhooks/wompi',
  '/webhooks/wompi',
  '/projects/invites',
] as const;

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

function isNoCredentialsPublicPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return NO_CREDENTIALS_PUBLIC_PATHS.some(
    (publicPath) =>
      normalized === publicPath ||
      normalized.startsWith(`${publicPath}/`) ||
      normalized === `/api${publicPath}` ||
      normalized.startsWith(`/api${publicPath}/`),
  );
}

/**
 * Sends HttpOnly session cookies (`withCredentials: true`) on internal API requests
 * (including /auth/login, /auth/logout, /auth/me, and protected routes),
 * while never attaching credentials to external third-party URLs or public checkout/invite calls.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const apiBaseUrl = inject(API_BASE_URL);
  const internalPath = extractPathIfInternal(req.url, apiBaseUrl);

  if (!internalPath || isNoCredentialsPublicPath(internalPath)) {
    return next(req);
  }

  if (req.withCredentials) {
    return next(req);
  }

  return next(req.clone({ withCredentials: true }));
};
