export type ProjectFilterStatus = 'all' | 'en-ejecucion' | 'por-firmar' | 'cerrado';

export interface ProjectFilterTab {
  readonly value: ProjectFilterStatus;
  readonly label: string;
}

export interface ProjectCardViewModel {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly status: Exclude<ProjectFilterStatus, 'all'>;
  readonly progressPercent: number;
  readonly crewInitials: readonly string[];
  readonly techniciansCount: number;
  readonly lastActaCode: string;
  readonly relativeTime: string;
  readonly searchText: string;
}

export const PROJECT_FILTER_TABS: readonly ProjectFilterTab[] = [
  { value: 'all', label: 'Todos' },
  { value: 'en-ejecucion', label: 'En ejecución' },
  { value: 'por-firmar', label: 'Por firmar' },
  { value: 'cerrado', label: 'Cerrados' },
];

export const MOCK_PROJECT_CARDS: readonly ProjectCardViewModel[] = [
  {
    id: 'torre-norte',
    name: 'Instalación Torre Norte',
    city: 'Barranquilla',
    status: 'en-ejecucion',
    progressPercent: 78,
    crewInitials: ['JM', 'CR', 'LP', 'AV'],
    techniciansCount: 4,
    lastActaCode: '#FT-0482',
    relativeTime: 'Hace 8 min',
    searchText: 'instalacion torre norte barranquilla #ft-0482',
  },
  {
    id: 'subestacion-sur',
    name: 'Mantenimiento Subestación Sur',
    city: 'Medellín',
    status: 'por-firmar',
    progressPercent: 95,
    crewInitials: ['DG', 'MS', 'KT'],
    techniciansCount: 3,
    lastActaCode: '#FT-0479',
    relativeTime: 'Hace 2 h',
    searchText: 'mantenimiento subestacion sur medellin #ft-0479',
  },
  {
    id: 'planta-industrial',
    name: 'Cableado Planta Industrial',
    city: 'Bogotá',
    status: 'cerrado',
    progressPercent: 100,
    crewInitials: ['RA', 'EV', 'NP', '+2'],
    techniciansCount: 5,
    lastActaCode: '#FT-0475',
    relativeTime: 'Ayer',
    searchText: 'cableado planta industrial bogota #ft-0475',
  },
  {
    id: 'camaras-cctv',
    name: 'Renovación Cámaras CCTV',
    city: 'Cali',
    status: 'en-ejecucion',
    progressPercent: 42,
    crewInitials: ['OC', 'FB', 'SL'],
    techniciansCount: 3,
    lastActaCode: '#FT-0471',
    relativeTime: 'Hace 3 días',
    searchText: 'renovacion camaras cctv cali #ft-0471',
  },
];
