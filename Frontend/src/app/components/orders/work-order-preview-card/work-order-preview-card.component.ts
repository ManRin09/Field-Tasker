import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { WorkOrderPreview } from '../../../models/work-order-preview.model';

@Component({
  selector: 'app-work-order-preview-card',
  templateUrl: './work-order-preview-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class WorkOrderPreviewCardComponent {
  readonly order = input.required<WorkOrderPreview>();
}
