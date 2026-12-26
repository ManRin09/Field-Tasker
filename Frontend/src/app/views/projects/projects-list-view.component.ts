import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { PlanUsageBarComponent } from '../../components/billing/plan-usage-bar/plan-usage-bar.component';
import { resolveProjectPermissions } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';
import { EntitlementsService } from '../../services/entitlements.service';
import { ProjectCardComponent } from './components/project-card/project-card.component';
import { ProjectsHeaderComponent } from './components/projects-header/projects-header.component';
import { ProjectsSubheaderComponent } from './components/projects-subheader/projects-subheader.component';
import {
  MOCK_PROJECT_CARDS,
  ProjectCardViewModel,
  ProjectFilterStatus,
} from './models/project-card-view.model';

function normalizeSearchToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

@Component({
  selector: 'app-projects-list-view',
  imports: [
    ProjectsHeaderComponent,
    ProjectsSubheaderComponent,
    ProjectCardComponent,
    PlanUsageBarComponent,
  ],
  templateUrl: './projects-list-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ProjectsListViewComponent {
  private readonly authService = inject(AuthService);
  private readonly entitlementsService = inject(EntitlementsService);

  protected readonly projects = signal<readonly ProjectCardViewModel[]>(MOCK_PROJECT_CARDS);
  protected readonly searchQuery = signal<string>('');
  protected readonly activeFilter = signal<ProjectFilterStatus>('all');
  protected readonly uiNotice = signal<string | null>(null);
  protected readonly hasUnreadNotifications = signal<boolean>(true);

  protected readonly entitlements = this.entitlementsService.entitlements;
  protected readonly upgradeNotice = this.entitlementsService.upgradeNotice;

  protected readonly permissions = computed(() =>
    resolveProjectPermissions(this.authService.getCurrentUser()?.role ?? 'ADMIN'),
  );

  protected readonly companyName = computed(() => 'Redes & Energía S.A.S.');
  protected readonly companyInitials = computed(() => 'RE');

  protected readonly planLabel = computed(() => {
    const currentPlan = this.entitlementsService.planLabel();
    return currentPlan ? `Plan ${currentPlan}` : 'Plan PRO';
  });

  protected readonly filteredProjects = computed<readonly ProjectCardViewModel[]>(() => {
    const filter = this.activeFilter();
    const query = normalizeSearchToken(this.searchQuery());

    return this.projects().filter((project) => {
      const matchesStatus = filter === 'all' || project.status === filter;
      const matchesSearch =
        !query ||
        normalizeSearchToken(project.searchText).includes(query) ||
        normalizeSearchToken(project.name).includes(query) ||
        normalizeSearchToken(project.city).includes(query);

      return matchesStatus && matchesSearch;
    });
  });

  protected readonly visibleCount = computed(() => this.filteredProjects().length);

  protected onSearchChange(nextQuery: string): void {
    this.searchQuery.set(nextQuery);
  }

  protected onFilterChange(nextFilter: ProjectFilterStatus): void {
    this.activeFilter.set(nextFilter);
  }

  protected onCreateProjectPreview(): void {
    this.uiNotice.set(
      'Creación de proyectos en preparación: esta vista solo muestra el layout y filtros locales.',
    );
  }

  protected onNotificationsClick(): void {
    this.hasUnreadNotifications.set(false);
    this.uiNotice.set('No hay alertas operativas pendientes por revisar.');
  }

  protected dismissUiNotice(): void {
    this.uiNotice.set(null);
  }

  protected dismissUpgradeNotice(): void {
    this.entitlementsService.dismissUpgradeNotice();
  }

  protected clearFilters(): void {
    this.searchQuery.set('');
    this.activeFilter.set('all');
  }
}
