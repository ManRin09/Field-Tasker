import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import {
  PROJECT_FILTER_TABS,
  ProjectFilterStatus,
  ProjectFilterTab,
} from '../../models/project-card-view.model';

@Component({
  selector: 'app-projects-subheader',
  templateUrl: './projects-subheader.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ProjectsSubheaderComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabBtn');

  readonly activeFilter = input<ProjectFilterStatus>('all');
  readonly visibleCount = input<number>(0);

  readonly filterChange = output<ProjectFilterStatus>();

  protected readonly tabs: readonly ProjectFilterTab[] = PROJECT_FILTER_TABS;
  protected readonly indicatorLeft = signal(0);
  protected readonly indicatorWidth = signal(0);

  constructor() {
    effect(() => {
      const current = this.activeFilter();
      const buttons = this.tabButtons();
      queueMicrotask(() => this.measureIndicator(current, buttons));
    });

    if (typeof window !== 'undefined') {
      const onResize = (): void => {
        this.measureIndicator(this.activeFilter(), this.tabButtons());
      };
      window.addEventListener('resize', onResize, { passive: true });
      this.destroyRef.onDestroy(() => window.removeEventListener('resize', onResize));
    }
  }

  protected countLabel(): string {
    const count = this.visibleCount();
    return count === 1 ? '1 proyecto' : `${count} proyectos`;
  }

  private measureIndicator(
    filter: ProjectFilterStatus,
    buttons: readonly ElementRef<HTMLButtonElement>[],
  ): void {
    const target = buttons.find(
      (btn) => btn.nativeElement.getAttribute('data-filter') === filter,
    )?.nativeElement;
    if (!target || target.offsetWidth === 0) {
      this.indicatorWidth.set(0);
      return;
    }
    this.indicatorLeft.set(target.offsetLeft);
    this.indicatorWidth.set(target.offsetWidth);
  }
}
