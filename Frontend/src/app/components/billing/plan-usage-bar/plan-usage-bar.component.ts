import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  computeUsagePercent,
  formatPlanDisplayName,
  isUnlimited,
  PlanUpgradeNotice,
  TenantEntitlements,
} from '../../../models/entitlements.model';

interface UsageMetricItem {
  readonly key: string;
  readonly label: string;
  readonly used: number;
  readonly max: number | null;
  readonly unlimited: boolean;
  readonly percent: number;
  readonly reached: boolean;
  readonly warning: boolean;
}

@Component({
  selector: 'app-plan-usage-bar',
  imports: [RouterLink],
  templateUrl: './plan-usage-bar.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class PlanUsageBarComponent {
  readonly entitlements = input<TenantEntitlements | null>(null);
  readonly upgradeNotice = input<PlanUpgradeNotice | null>(null);
  readonly canManageBilling = input<boolean>(false);
  readonly compact = input<boolean>(false);

  readonly dismissNotice = output<void>();

  protected readonly planDisplayName = computed(() => {
    const data = this.entitlements();
    return data ? formatPlanDisplayName(data.planName || data.plan) : null;
  });

  protected readonly metrics = computed<readonly UsageMetricItem[]>(() => {
    const data = this.entitlements();
    if (!data) {
      return [];
    }

    const items: Array<{ key: string; label: string; used: number; max: number | null }> = [
      {
        key: 'projects',
        label: 'Proyectos',
        used: data.usage.projects,
        max: data.limits.maxProjects,
      },
      {
        key: 'technicians',
        label: 'Técnicos',
        used: data.usage.technicians,
        max: data.limits.maxTechnicians,
      },
      {
        key: 'supervisors',
        label: 'Supervisores',
        used: data.usage.supervisors,
        max: data.limits.maxSupervisors,
      },
      {
        key: 'evidences',
        label: 'Evidencias / mes',
        used: data.usage.evidencesThisMonth,
        max: data.limits.maxEvidencesPerMonth,
      },
    ];

    return items.map((item) => {
      const unlimited = isUnlimited(item.max);
      const percent = computeUsagePercent(item.used, item.max);
      const reached = !unlimited && item.max !== null && item.used >= item.max;
      const warning = !unlimited && !reached && percent >= 80;
      return {
        ...item,
        unlimited,
        percent,
        reached,
        warning,
      };
    });
  });

  protected onDismiss(): void {
    this.dismissNotice.emit();
  }
}
