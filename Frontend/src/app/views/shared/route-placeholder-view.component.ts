import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-route-placeholder-view',
  imports: [RouterLink],
  template: `
    <main class="min-h-screen bg-ft-canvas text-ft-ink flex items-center justify-center px-6 py-16">
      <section class="ft-page-enter w-full max-w-xl bg-ft-panel border border-ft-neutral/40 p-8 rounded-none">
        <h1 class="text-2xl font-bold text-ft-ink tracking-tight mb-3">{{ heading }}</h1>
        <p class="text-sm text-ft-muted leading-relaxed mb-6">{{ description }}</p>
        <a
          class="ft-btn-tactile inline-flex items-center justify-center px-5 py-2.5 text-xs font-semibold uppercase tracking-wider bg-ft-accent text-ft-canvas hover:bg-ft-accent-hover rounded-none"
          routerLink="/"
        >
          Volver al inicio
        </a>
      </section>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class RoutePlaceholderViewComponent {
  private readonly route = inject(ActivatedRoute);

  protected readonly heading =
    typeof this.route.snapshot.data['heading'] === 'string'
      ? this.route.snapshot.data['heading']
      : 'FieldTasker';

  protected readonly description =
    typeof this.route.snapshot.data['description'] === 'string'
      ? this.route.snapshot.data['description']
      : 'Vista en construcción.';
}
