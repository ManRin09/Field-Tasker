import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SubscriptionExpiryBannerComponent } from './components/billing/subscription-expiry-banner/subscription-expiry-banner.component';

@Component({
  imports: [RouterOutlet, SubscriptionExpiryBannerComponent],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
