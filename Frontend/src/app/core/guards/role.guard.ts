import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { map } from 'rxjs';
import { AnyUserRoleInput, AuthSessionUser, normalizeUserRole } from '../models/auth.model';
import { AuthService } from '../services/auth.service';

export function roleGuard(allowedRoles: readonly AnyUserRoleInput[]): CanActivateFn {
  const normalizedAllowed = new Set(
    allowedRoles
      .map((role) => normalizeUserRole(role))
      .filter((role): role is NonNullable<typeof role> => role !== null),
  );

  const evaluateUser = (
    user: AuthSessionUser | null,
    router: Router,
    targetUrl: string,
  ): boolean | UrlTree => {
    if (!user) {
      return router.createUrlTree(['/auth/login'], {
        queryParams: { returnUrl: targetUrl },
      });
    }

    const userRole = normalizeUserRole(user.role);
    if (userRole && normalizedAllowed.has(userRole)) {
      return true;
    }

    return router.createUrlTree(['/acceso-denegado']);
  };

  return (_route, state) => {
    const authService = inject(AuthService);
    const router = inject(Router);

    if (authService.isHydrated()) {
      return evaluateUser(authService.getCurrentUser(), router, state.url);
    }

    return authService
      .hydrateSession()
      .pipe(map((user) => evaluateUser(user, router, state.url)));
  };
}
