import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { normalizeJoinCode } from '../services/pending-invite.service';

export const guestGuard: CanActivateFn = (route) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const inviteCode = normalizeJoinCode(
    route.queryParamMap.get('invite') ??
      route.queryParamMap.get('code') ??
      route.queryParamMap.get('placa'),
  );

  const buildAuthenticatedRedirect = (role?: Parameters<AuthService['getDefaultRouteForRole']>[0]) => {
    if (inviteCode) {
      return router.createUrlTree(['/join'], {
        queryParams: { code: inviteCode },
      });
    }
    const targetRoute = authService.getDefaultRouteForRole(role);
    return router.createUrlTree([targetRoute]);
  };

  if (authService.isSessionActive()) {
    return buildAuthenticatedRedirect(authService.getCurrentUser()?.role);
  }

  if (authService.isHydrated()) {
    return true;
  }

  return authService.hydrateSession().pipe(
    map((user) => {
      if (!user) {
        return true;
      }
      return buildAuthenticatedRedirect(user.role);
    }),
  );
};
