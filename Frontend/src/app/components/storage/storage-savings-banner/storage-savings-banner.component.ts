import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-storage-savings-banner',
  templateUrl: './storage-savings-banner.component.html',
  styleUrl: './storage-savings-banner.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class StorageSavingsBannerComponent {}
