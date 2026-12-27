import { ProjectStatus, ProjectSummary } from '../../../models/project-detail.model';

export type ProjectFilterStatus = 'all' | 'en-ejecucion' | 'por-firmar' | 'cerrado';

export interface ProjectFilterTab {
  readonly value: ProjectFilterStatus;
  readonly label: string;
}

export interface ProjectCardViewModel {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly clientName: string;
  readonly description: string;
  readonly city: string;
  readonly address: string;
  readonly country: string;
  readonly apiStatus: ProjectStatus;
  readonly status: Exclude<ProjectFilterStatus, 'all'>;
  readonly progressPercent: number;
  readonly crewInitials: readonly string[];
  readonly techniciansCount: number;
  readonly lastActaCode: string | null;
  readonly relativeTime: string;
  readonly updatedAt: string;
}

export const PROJECT_FILTER_TABS: readonly ProjectFilterTab[] = [
  { value: 'all', label: 'Todos' },
  { value: 'en-ejecucion', label: 'En ejecución' },
  { value: 'por-firmar', label: 'Por firmar' },
  { value: 'cerrado', label: 'Cerrados' },
];

export function mapApiStatusToFilter(status: ProjectStatus): Exclude<ProjectFilterStatus, 'all'> {
  switch (status) {
    case 'COMPLETED':
      return 'cerrado';
    case 'PENDING_SIGNATURE':
    case 'PAUSED':
      return 'por-firmar';
    case 'ACTIVE':
    default:
      return 'en-ejecucion';
  }
}

export function mapFilterToApiStatus(filter: ProjectFilterStatus): ProjectStatus | undefined {
  switch (filter) {
    case 'en-ejecucion':
      return 'ACTIVE';
    case 'por-firmar':
      return 'PENDING_SIGNATURE';
    case 'cerrado':
      return 'COMPLETED';
    case 'all':
    default:
      return undefined;
  }
}

export function extractCompanyInitials(name: string | null | undefined): string {
  const cleaned = (name ?? '')
    .replace(/&/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  if (cleaned.length === 0) {
    return 'FT';
  }
  if (cleaned.length === 1) {
    return cleaned[0].slice(0, 2).toUpperCase();
  }
  return `${cleaned[0][0] ?? ''}${cleaned[1][0] ?? ''}`.toUpperCase();
}

export function formatRelativeTime(isoDate: string, nowMs: number = Date.now()): string {
  const parsedMs = Date.parse(isoDate);
  if (Number.isNaN(parsedMs)) {
    return 'Reciente';
  }

  const diffSeconds = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
  if (diffSeconds < 60) {
    return 'Hace un momento';
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `Hace ${diffMinutes} min`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `Hace ${diffHours} h`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) {
    return 'Ayer';
  }

  if (diffDays < 30) {
    return `Hace ${diffDays} días`;
  }

  const diffMonths = Math.floor(diffDays / 30);
  return diffMonths === 1 ? 'Hace 1 mes' : `Hace ${diffMonths} meses`;
}

export function mapSummaryToCardViewModel(summary: ProjectSummary): ProjectCardViewModel {
  const locationParts = [summary.city?.trim(), summary.address?.trim()].filter(Boolean);
  return {
    id: summary.id,
    code: summary.code,
    name: summary.name,
    clientName: summary.clientName ?? '',
    description: summary.description ?? '',
    city: summary.city?.trim() || (locationParts[0] ?? 'Sin ciudad'),
    address: summary.address?.trim() ?? '',
    country: summary.country?.trim() || 'Colombia',
    apiStatus: summary.status,
    status: mapApiStatusToFilter(summary.status),
    progressPercent: summary.progressPercent,
    crewInitials: summary.crewInitials ?? [],
    techniciansCount: summary.assignedTechniciansCount,
    lastActaCode: summary.lastActaCode ?? null,
    relativeTime: formatRelativeTime(summary.updatedAt),
    updatedAt: summary.updatedAt,
  };
}
