import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { API_BASE_URL } from '../config/api.config';
import { AuthService } from '../services/auth.service';

const PUBLIC_EXCLUDED_PATHS = [
  '/auth/login',
  '/auth/refresh',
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

function isPublicExcludedPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return PUBLIC_EXCLUDED_PATHS.some(
    (publicPath) =>
      normalized === publicPath ||
      normalized.startsWith(`${publicPath}/`) ||
      normalized === `/api${publicPath}` ||
      normalized.startsWith(`/api${publicPath}/`),
  );
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.headers.has('Authorization')) {
    return next(req);
  }

  const apiBaseUrl = inject(API_BASE_URL);
  const internalPath = extractPathIfInternal(req.url, apiBaseUrl);

  if (!internalPath || isPublicExcludedPath(internalPath)) {
    return next(req);
  }

  const authService = inject(AuthService);
  const token = authService.getValidToken();

  if (!token) {
    return next(req);
  }

  const authenticatedReq = req.clone({
    setHeaders: {
      Authorization: `Bearer ${token}`,
    },
  });

  return next(authenticatedReq);
};
