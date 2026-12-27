import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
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
  readonly canEdit = input<boolean>(false);
  readonly canDelete = input<boolean>(false);

  readonly editClick = output<ProjectCardViewModel>();
  readonly deleteClick = output<ProjectCardViewModel>();

  protected readonly isCompleted = computed(() => this.project().progressPercent >= 100);

  protected readonly techniciansLabel = computed(() => {
    const count = this.project().techniciansCount;
    if (count === 0) {
      return 'Sin técnicos';
    }
    return count === 1 ? '1 técnico' : `${count} técnicos`;
  });

  protected avatarTooltip(initials: string): string {
    const trimmed = initials.trim();
    if (trimmed.startsWith('+')) {
      return `${trimmed} técnicos adicionales`;
    }
    return `Técnico · ${trimmed}`;
  }

  protected onEdit(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.editClick.emit(this.project());
  }

  protected onDelete(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.deleteClick.emit(this.project());
  }
}
