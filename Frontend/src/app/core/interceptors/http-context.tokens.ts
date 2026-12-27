import { HttpContextToken } from '@angular/common/http';

/**
 * When true, a 401 response will not trigger automatic redirect to /auth/login
 * (used for silent HttpOnly cookie session hydration and logout).
 */
export const SKIP_AUTH_REDIRECT = new HttpContextToken<boolean>(() => false);

/**
 * When true, a 403 response is handled inline by the calling view instead of
 * redirecting away to /acceso-denegado.
 */
export const HANDLE_FORBIDDEN_INLINE = new HttpContextToken<boolean>(() => false);
