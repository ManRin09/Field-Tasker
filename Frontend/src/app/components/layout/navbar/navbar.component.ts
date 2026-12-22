import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

const LOGO_URL =
  'https://lh3.googleusercontent.com/aida/ALJJyrDYcoEYrrmcij67abLmW1ss1iLfGV5D6vTGMoQugY7YSa5iKXGkXtjxULKYnSqVGoVWX7uuQvavIKVMyAusNJu_9ZIQKEbI2IH-f6nvYnlFxPOXL-qnV8Q5_9h3CiEYMfJRLHviZY2Z5RJdyLk4sCYXSLExMurws4GmRRXmeDCDpXwcsUHFKo7fGCe5Or_8cxjgiMX8NNjzJ8IpO0Gh-2zZoYUZf5cfQhvlz0y6-01u';

@Component({
  selector: 'app-navbar',
  imports: [RouterLink],
  templateUrl: './navbar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class NavbarComponent {
  protected readonly logoUrl = LOGO_URL;
  protected readonly logoLoadFailed = signal(false);

  protected onLogoError(): void {
    this.logoLoadFailed.set(true);
  }
}
