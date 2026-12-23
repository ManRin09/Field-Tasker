import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PricingPlan } from '../../../models/pricing-plan.model';

@Component({
  selector: 'app-plan-card',
  imports: [RouterLink],
  templateUrl: './plan-card.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-full' },
})
export class PlanCardComponent {
  readonly plan = input.required<PricingPlan>();
}
