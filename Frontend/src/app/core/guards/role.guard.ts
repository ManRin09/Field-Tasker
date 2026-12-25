import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AnyUserRoleInput, normalizeUserRole } from '../models/auth.model';
import { AuthService } from '../services/auth.service';

export function roleGuard(allowedRoles: readonly AnyUserRoleInput[]): CanActivateFn {
  const normalizedAllowed = new Set(
    allowedRoles
      .map((role) => normalizeUserRole(role))
      .filter((role): role is NonNullable<typeof role> => role !== null),
  );

  return (_route, state) => {
    const authService = inject(AuthService);
    const router = inject(Router);

    const user = authService.getCurrentUser();
    if (!user) {
      return router.createUrlTree(['/auth/login'], {
        queryParams: { returnUrl: state.url },
      });
    }

    const userRole = normalizeUserRole(user.role);
    if (userRole && normalizedAllowed.has(userRole)) {
      return true;
    }

    return router.createUrlTree(['/acceso-denegado']);
  };
}
