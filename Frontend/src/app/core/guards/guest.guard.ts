import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const guestGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isSessionActive()) {
    const targetRoute = authService.getDefaultRouteForRole(authService.getCurrentUser()?.role);
    return router.createUrlTree([targetRoute]);
  }

  if (authService.isHydrated()) {
    return true;
  }

  return authService.hydrateSession().pipe(
    map((user) => {
      if (!user) {
        return true;
      }
      const targetRoute = authService.getDefaultRouteForRole(user.role);
      return router.createUrlTree([targetRoute]);
    }),
  );
};
