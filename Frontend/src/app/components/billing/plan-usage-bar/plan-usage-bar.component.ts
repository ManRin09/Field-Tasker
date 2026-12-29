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
  readonly isPerProjectHint: boolean;
  readonly displayText: string;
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
  readonly scope = input<'tenant' | 'project'>('tenant');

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

    const isProjectScope = this.scope() === 'project';
    const items: Array<{
      key: string;
      label: string;
      used: number;
      max: number | null;
      perProjectHint: boolean;
    }> = [
      {
        key: 'projects',
        label: 'Proyectos',
        used: data.usage.projects,
        max: data.limits.maxProjects,
        perProjectHint: false,
      },
      {
        key: 'technicians',
        label: isProjectScope ? 'Técnicos (proyecto)' : 'Técnicos',
        used: data.usage.technicians,
        max: data.limits.maxTechnicians,
        perProjectHint: !isProjectScope,
      },
      {
        key: 'supervisors',
        label: isProjectScope ? 'Supervisores (proyecto)' : 'Supervisores',
        used: data.usage.supervisors,
        max: data.limits.maxSupervisors,
        perProjectHint: !isProjectScope,
      },
      {
        key: 'evidences',
        label: 'Evidencias / mes',
        used: data.usage.evidencesThisMonth,
        max: data.limits.maxEvidencesPerMonth,
        perProjectHint: false,
      },
    ];

    return items.map((item) => {
      const unlimited = isUnlimited(item.max);
      if (item.perProjectHint) {
        return {
          key: item.key,
          label: item.label,
          used: item.used,
          max: item.max,
          unlimited,
          percent: 0,
          reached: false,
          warning: false,
          isPerProjectHint: true,
          displayText: unlimited ? 'Ilimitado / proyecto' : `Hasta ${item.max} / proyecto`,
        };
      }

      const percent = computeUsagePercent(item.used, item.max);
      const reached = !unlimited && item.max !== null && item.used >= item.max;
      const warning = !unlimited && !reached && percent >= 80;
      return {
        key: item.key,
        label: item.label,
        used: item.used,
        max: item.max,
        unlimited,
        percent,
        reached,
        warning,
        isPerProjectHint: false,
        displayText: unlimited ? `${item.used} / Ilimitado` : `${item.used} / ${item.max}`,
      };
    });
  });

  protected onDismiss(): void {
    this.dismissNotice.emit();
  }
}
