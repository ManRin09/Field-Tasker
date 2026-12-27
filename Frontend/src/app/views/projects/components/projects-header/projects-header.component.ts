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
  readonly companyName = input<string>('');
  readonly companyInitials = input<string>('FT');
  readonly planLabel = input<string>('');
  readonly canCreateProject = input<boolean>(false);
  readonly hasUnreadNotifications = input<boolean>(false);
  readonly notificationsOpen = input<boolean>(false);

  readonly searchChange = output<string>();
  readonly createProjectClick = output<void>();
  readonly notificationsClick = output<void>();
  readonly closeNotifications = output<void>();
  readonly logoutClick = output<void>();

  protected onSearchInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchChange.emit(value);
  }
}
