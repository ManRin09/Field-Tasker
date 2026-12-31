import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ActasFileExplorerComponent } from '../../components/actas/actas-file-explorer/actas-file-explorer.component';
import { resolveProjectPermissions } from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-actas-view',
  imports: [RouterLink, ActasFileExplorerComponent],
  template: `
    <main class="min-h-screen bg-surface text-on-surface px-4 md:px-6 py-6 md:py-8">
      <div class="max-w-[1440px] mx-auto space-y-6">
        <header class="flex flex-wrap items-center justify-between gap-4 border-b border-surface-variant pb-4">
          <div>
            <p class="font-mono text-[11px] uppercase tracking-wider text-secondary">
              Repositorio documental
            </p>
            <h1 class="text-2xl font-bold text-ft-ink tracking-tight">Actas y Firmas</h1>
            <p class="text-xs sm:text-sm text-ft-muted mt-1">
              Organiza carpetas jerárquicas, actas firmadas, PDFs y soportes generales de tu empresa.
            </p>
          </div>
          <a
            routerLink="/projects"
            class="ft-btn-tactile inline-flex items-center gap-2 px-4 py-2 text-xs font-mono uppercase tracking-wider border border-surface-variant text-ft-ink hover:border-primary-container rounded-md"
          >
            <span class="material-symbols-outlined text-[16px]">arrow_back</span>
            Volver a proyectos
          </a>
        </header>

        <app-actas-file-explorer
          [projectId]="null"
          [canManage]="permissions().canAssignTasks"
          [canDeleteRecursive]="permissions().canDeleteProject"
          [canUpload]="permissions().canUploadEvidence"
        />
      </div>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class ActasViewComponent {
  private readonly authService = inject(AuthService);

  protected readonly permissions = computed(() =>
    resolveProjectPermissions(this.authService.currentUser()?.role),
  );
}
