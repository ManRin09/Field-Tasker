import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';

@Component({
  selector: 'app-auth-header',
  imports: [RouterLink],
  templateUrl: './auth-header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class AuthHeaderComponent {
  readonly ctaLabel = input('Ya tengo cuenta · Iniciar sesión');
  readonly ctaRoute = input('/login');
  readonly ctaQueryParams = input<Params | null>(null);
}
