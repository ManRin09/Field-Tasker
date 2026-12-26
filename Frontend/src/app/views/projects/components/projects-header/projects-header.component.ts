import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-projects-header',
  imports: [RouterLink],
  templateUrl: './projects-header.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block sticky top-0 z-50' },
})
export class ProjectsHeaderComponent {
  readonly searchQuery = input<string>('');
  readonly companyName = input<string>('Redes & Energía S.A.S.');
  readonly companyInitials = input<string>('RE');
  readonly planLabel = input<string>('Plan PRO');
  readonly hasUnreadNotifications = input<boolean>(true);

  readonly searchChange = output<string>();
  readonly createProjectClick = output<void>();
  readonly notificationsClick = output<void>();

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchChange.emit(value);
  }
}
