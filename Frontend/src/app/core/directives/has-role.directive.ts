import {
  Directive,
  effect,
  inject,
  input,
  TemplateRef,
  ViewContainerRef,
} from '@angular/core';
import { AnyUserRoleInput, normalizeUserRole, UserRole } from '../models/auth.model';
import { AuthService } from '../services/auth.service';

@Directive({
  selector: '[appHasRole]',
})
export class HasRoleDirective {
  private readonly templateRef = inject(TemplateRef<unknown>);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly authService = inject(AuthService);

  readonly appHasRole = input.required<AnyUserRoleInput | readonly AnyUserRoleInput[]>();

  private hasEmbeddedView = false;

  constructor() {
    effect(() => {
      const allowedInput = this.appHasRole();
      const allowedList = Array.isArray(allowedInput) ? allowedInput : [allowedInput];
      const allowedRoles = new Set<UserRole>(
        allowedList
          .map((role) => normalizeUserRole(role))
          .filter((role): role is UserRole => role !== null),
      );

      const currentRole = normalizeUserRole(this.authService.currentUser()?.role);
      const isAllowed = currentRole !== null && allowedRoles.has(currentRole);

      if (isAllowed && !this.hasEmbeddedView) {
        this.viewContainer.createEmbeddedView(this.templateRef);
        this.hasEmbeddedView = true;
      } else if (!isAllowed && this.hasEmbeddedView) {
        this.viewContainer.clear();
        this.hasEmbeddedView = false;
      }
    });
  }
}
