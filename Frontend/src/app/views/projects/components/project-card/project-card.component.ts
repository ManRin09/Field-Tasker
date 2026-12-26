import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ProjectCardViewModel } from '../../models/project-card-view.model';

@Component({
  selector: 'app-project-card',
  imports: [RouterLink],
  templateUrl: './project-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
})
export class ProjectCardComponent {
  readonly project = input.required<ProjectCardViewModel>();

  protected readonly isCompleted = computed(() => this.project().progressPercent >= 100);

  protected readonly techniciansLabel = computed(() => {
    const count = this.project().techniciansCount;
    return count === 1 ? '1 técnico' : `${count} técnicos`;
  });
}
