import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, interval } from 'rxjs';
import { AuthHeaderComponent } from '../../../components/layout/auth-header/auth-header.component';
import { FooterComponent } from '../../../components/layout/footer/footer.component';
import { ApiRequestError } from '../../../core/models/auth.model';
import { AuthService } from '../../../core/services/auth.service';
import {
  InviteStatusResponse,
  ProjectMemberApprovalStatus,
} from '../../../models/project-detail.model';
import { ProjectsService } from '../../../services/projects.service';
import {
  normalizeJoinCode,
  PENDING_INVITE_STORAGE_KEY,
} from '../join-invite/join-invite-view.component';

const POLL_INTERVAL_MS = 15_000;

@Component({
  selector: 'app-join-waiting-view',
  imports: [RouterLink, AuthHeaderComponent, FooterComponent],
  templateUrl: './join-waiting-view.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
})
export class JoinWaitingViewComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly projectsService = inject(ProjectsService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly statusData = signal<InviteStatusResponse | null>(null);
  protected readonly isLoading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly inviteCode = signal('');

  protected readonly companyName = computed(
    () => this.statusData()?.companyName ?? this.navState?.companyName ?? 'Empresa FieldTasker',
  );
  protected readonly projectName = computed(
    () => this.statusData()?.projectName ?? this.navState?.projectName ?? 'Proyecto asignado',
  );
  protected readonly plateCode = computed(
    () => this.statusData()?.plate ?? this.navState?.plate ?? '',
  );
  protected readonly membershipStatus = computed<ProjectMemberApprovalStatus | null>(
    () => this.statusData()?.status ?? this.navState?.status ?? null,
  );
  protected readonly companyInitials = computed(() => {
    const parts = this.companyName().trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      return 'FT';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  });

  private readonly navState = (
    typeof history !== 'undefined' ? (history.state as Partial<InviteStatusResponse> | null) : null
  );

  constructor() {
    const queryCode = normalizeJoinCode(this.route.snapshot.queryParamMap.get('code'));
    let storedCode = '';
    try {
      if (typeof sessionStorage !== 'undefined') {
        storedCode = normalizeJoinCode(sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY));
      }
    } catch {
      // Ignore storage access restrictions
    }

    this.inviteCode.set(queryCode || storedCode);
    this.refreshStatus();

    interval(POLL_INTERVAL_MS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (this.membershipStatus() === 'PENDING' && !this.isLoading()) {
          this.refreshStatus();
        }
      });
  }

  protected refreshStatus(): void {
    if (this.isLoading()) {
      return;
    }

    this.isLoading.set(true);
    this.errorMessage.set(null);

    const codeParam = this.inviteCode() || undefined;
    this.projectsService
      .getInviteStatus(codeParam)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoading.set(false)),
      )
      .subscribe({
        next: (response) => {
          this.statusData.set(response);
        },
        error: (error: unknown) => {
          this.errorMessage.set(
            error instanceof ApiRequestError
              ? error.message
              : 'No se pudo consultar el estado de tu solicitud.',
          );
        },
      });
  }

  protected logout(): void {
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }

    this.authService.logout().subscribe(() => {
      void this.router.navigate(['/auth/login']);
    });
  }
}
