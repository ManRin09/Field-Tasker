import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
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
  readonly activeFilter = input<ProjectFilterStatus>('all');
  readonly visibleCount = input<number>(0);

  readonly filterChange = output<ProjectFilterStatus>();

  protected readonly tabs: readonly ProjectFilterTab[] = PROJECT_FILTER_TABS;

  protected countLabel(): string {
    const count = this.visibleCount();
    return count === 1 ? '1 proyecto' : `${count} proyectos`;
  }
}
