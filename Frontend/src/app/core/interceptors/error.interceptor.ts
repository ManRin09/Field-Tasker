import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError, TimeoutError } from 'rxjs';
import { ApiErrorEnvelope, ApiRequestError, type DowngradeBlockReason } from '../models/auth.model';
import { AuthService } from '../services/auth.service';
import { HANDLE_FORBIDDEN_INLINE, SKIP_AUTH_REDIRECT } from './http-context.tokens';

function isAuthEndpointWithoutRedirect(url: string): boolean {
  const withoutQuery = url.split('?')[0] ?? url;
  return /\/auth\/(login|logout)\/?$/i.test(withoutQuery);
}

function parseErrorEnvelope(body: unknown): Partial<ApiErrorEnvelope> | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return null;
  }
  return body as Partial<ApiErrorEnvelope>;
}

function resolveErrorDetails(error: HttpErrorResponse): {
  readonly statusCode: number;
  readonly code: string | null;
  readonly limit: string | null;
  readonly feature: string | null;
  readonly role: string | null;
  readonly isAdmin: boolean | null;
  readonly expiresAt: string | null;
  readonly reasons: readonly DowngradeBlockReason[];
  readonly message: string;
  readonly messages: readonly string[];
  readonly path: string | null;
  readonly requestId: string | null;
} {
  const envelope = parseErrorEnvelope(error.error);
  const statusCode =
    typeof envelope?.statusCode === 'number' ? envelope.statusCode : error.status || 500;
  const code =
    typeof envelope?.code === 'string' && envelope.code.trim().length > 0
      ? envelope.code.trim()
      : null;
  const limit =
    typeof envelope?.limit === 'string' && envelope.limit.trim().length > 0
      ? envelope.limit.trim()
      : null;
  const feature =
    typeof envelope?.feature === 'string' && envelope.feature.trim().length > 0
      ? envelope.feature.trim()
      : null;
  const role =
    typeof envelope?.role === 'string' && envelope.role.trim().length > 0
      ? envelope.role.trim()
      : null;
  const isAdmin = typeof envelope?.isAdmin === 'boolean' ? envelope.isAdmin : null;
  const expiresAt = typeof envelope?.expiresAt === 'string' ? envelope.expiresAt : null;
  const reasons = Array.isArray(envelope?.reasons)
    ? (envelope.reasons as readonly DowngradeBlockReason[])
    : [];
  const path = typeof envelope?.path === 'string' ? envelope.path : (error.url ?? null);
  const requestId = typeof envelope?.requestId === 'string' ? envelope.requestId : null;

  const rawMessage = envelope?.message;
  if (Array.isArray(rawMessage) && rawMessage.length > 0) {
    const messages = rawMessage.map((entry) => String(entry));
    return {
      statusCode,
      code,
      limit,
      feature,
      role,
      isAdmin,
      expiresAt,
      reasons,
      message: messages[0],
      messages,
      path,
      requestId,
    };
  }

  if (typeof rawMessage === 'string' && rawMessage.trim().length > 0) {
    return {
      statusCode,
      code,
      limit,
      feature,
      role,
      isAdmin,
      expiresAt,
      reasons,
      message: rawMessage.trim(),
      messages: [rawMessage.trim()],
      path,
      requestId,
    };
  }

  const fallbackByStatus: Record<number, string> = {
    0: 'No se pudo conectar con el servidor. Verifica tu conexión.',
    400: 'Los datos enviados no son válidos.',
    401: 'Tu sesión expiró o no es válida. Inicia sesión nuevamente.',
    403: 'No tienes permisos suficientes para acceder a este recurso.',
    404: 'El recurso solicitado no fue encontrado.',
    408: 'La solicitud excedió el tiempo máximo de espera.',
    409: 'Ya existe un registro con los datos proporcionados.',
    500: 'Ocurrió un error interno en el servidor. Intenta nuevamente.',
  };

  const message =
    fallbackByStatus[statusCode] ?? 'Ocurrió un error inesperado al procesar la solicitud.';

  return {
    statusCode,
    code,
    limit,
    feature,
    role,
    isAdmin,
    expiresAt,
    reasons,
    message,
    messages: [message],
    path,
    requestId,
  };
}

export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return next(req).pipe(
    catchError((error: unknown) => {
      if (error instanceof TimeoutError) {
        return throwError(
          () =>
            new ApiRequestError({
              statusCode: 408,
              message: 'La solicitud excedió el tiempo máximo de espera.',
              path: req.url,
              originalError: error,
            }),
        );
      }

      if (error instanceof HttpErrorResponse) {
        const details = resolveErrorDetails(error);

        const skipRedirect = req.context.get(SKIP_AUTH_REDIRECT);

        if (details.statusCode === 401 && !skipRedirect && !isAuthEndpointWithoutRedirect(req.url)) {
          authService.clearSession();
          const currentUrl = router.url;
          const isAuthPage =
            currentUrl.startsWith('/auth/login') ||
            currentUrl.startsWith('/login') ||
            currentUrl.startsWith('/registro');
          void router.navigate(['/auth/login'], {
            queryParams: isAuthPage ? undefined : { returnUrl: currentUrl },
          });
        } else if (
          (details.statusCode === 403 || details.statusCode === 402) &&
          details.code === 'SUBSCRIPTION_EXPIRED'
        ) {
          const isAdmin =
            details.isAdmin === true || authService.getCurrentUser()?.role === 'ADMIN';
          const currentUrl = router.url;
          if (isAdmin) {
            if (!currentUrl.startsWith('/facturacion') && !currentUrl.startsWith('/billing')) {
              void router.navigate(['/facturacion'], { queryParams: { reason: 'expired' } });
            }
          } else if (!currentUrl.startsWith('/suscripcion-vencida')) {
            void router.navigate(['/suscripcion-vencida']);
          }
        } else if (details.statusCode === 403) {
          const handleForbiddenInline = req.context.get(HANDLE_FORBIDDEN_INLINE);
          const isPlanEntitlementError =
            details.code === 'PLAN_LIMIT_REACHED' ||
            details.code === 'FEATURE_NOT_AVAILABLE' ||
            details.code === 'PLAN_QR_NOT_ALLOWED';
          if (
            !handleForbiddenInline &&
            !isPlanEntitlementError &&
            !router.url.startsWith('/acceso-denegado')
          ) {
            void router.navigate(['/acceso-denegado']);
          }
        }

        return throwError(
          () =>
            new ApiRequestError({
              statusCode: details.statusCode,
              code: details.code,
              limit: details.limit,
              feature: details.feature,
              role: details.role,
              isAdmin: details.isAdmin,
              expiresAt: details.expiresAt,
              reasons: details.reasons,
              message: details.message,
              messages: details.messages,
              path: details.path,
              requestId: details.requestId,
              originalError: error,
            }),
        );
      }

      return throwError(() => error);
    }),
  );
};
