import type {
  ProjectCrewMember,
  TaskFormFieldType,
  TaskPriority,
} from '../../../models/project-detail.model';

export interface ParsedBulkRowDraft {
  readonly title: string;
  readonly assignedToUserId: string;
  readonly unmatchedAssigneeRaw: string;
  readonly priority: TaskPriority;
  readonly dueDate: string;
  readonly questionLabel: string;
  readonly questionType: TaskFormFieldType | '';
  readonly dateMode: 'manual' | 'auto';
  readonly multiline: boolean;
  readonly optionsText: string;
  readonly required: boolean;
}

const VALID_FIELD_TYPES: ReadonlySet<string> = new Set([
  'DATE',
  'TIME',
  'TEXT',
  'INTEGER',
  'DECIMAL',
  'SINGLE_SELECT',
  'MULTI_SELECT',
  'PHOTO',
  'FILE',
]);

function normalizeText(raw: string): string {
  return raw
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function parseOptionsText(raw: string): string[] {
  const parts = raw
    .split(/[,;|]/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const part of parts) {
    const key = part.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(part);
    }
  }
  return unique;
}

function splitDelimitedLine(line: string, delimiter: '\t' | ',' | ';'): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((cell) => cell.trim());
  }

  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectDelimiter(lines: readonly string[]): '\t' | ',' | ';' {
  const sample = lines[0] ?? '';
  if (sample.includes('\t')) {
    return '\t';
  }
  const semiCount = (sample.match(/;/g) ?? []).length;
  const commaCount = (sample.match(/,/g) ?? []).length;
  return semiCount > commaCount ? ';' : ',';
}

function isHeaderRow(cells: readonly string[]): boolean {
  const first = normalizeText(cells[0] ?? '');
  const second = normalizeText(cells[1] ?? '');
  return (
    (first === 'titulo' || first === 'title' || first === 'tarea') &&
    (second.includes('asign') || second.includes('responsable') || second === 'assignee' || second === '')
  );
}

function resolveAssigneeUserId(
  raw: string,
  users: readonly ProjectCrewMember[],
): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const byId = users.find((u) => u.userId === trimmed);
  if (byId) {
    return byId.userId;
  }
  const lowerEmail = trimmed.toLowerCase();
  const byEmail = users.find((u) => u.email.toLowerCase() === lowerEmail);
  if (byEmail) {
    return byEmail.userId;
  }
  const normName = normalizeText(trimmed);
  const byName = users.find((u) => normalizeText(u.fullName) === normName);
  if (byName) {
    return byName.userId;
  }
  const partialName = users.find((u) =>
    normalizeText(u.fullName).includes(normName),
  );
  return partialName?.userId ?? '';
}

function resolvePriority(raw: string): TaskPriority {
  const norm = normalizeText(raw);
  switch (norm) {
    case 'low':
    case 'baja':
    case 'bajo':
      return 'LOW';
    case 'high':
    case 'alta':
    case 'alto':
      return 'HIGH';
    case 'urgent':
    case 'urgente':
    case 'critica':
    case 'critico':
      return 'URGENT';
    default:
      return 'MEDIUM';
  }
}

function resolveFieldType(raw: string): TaskFormFieldType | '' {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const upper = trimmed.toUpperCase();
  if (VALID_FIELD_TYPES.has(upper)) {
    return upper as TaskFormFieldType;
  }
  const norm = normalizeText(trimmed);
  if (norm === 'fecha' || norm === 'date') return 'DATE';
  if (norm === 'hora' || norm === 'time') return 'TIME';
  if (norm === 'texto' || norm === 'text') return 'TEXT';
  if (norm === 'entero' || norm === 'numero entero' || norm === 'integer' || norm === 'int') return 'INTEGER';
  if (norm === 'decimal' || norm === 'numero decimal' || norm === 'float' || norm === 'number') return 'DECIMAL';
  if (norm.includes('unica') || norm === 'single' || norm === 'single_select' || norm === 'radio') return 'SINGLE_SELECT';
  if (norm.includes('multiple') || norm === 'multi' || norm === 'multi_select' || norm === 'checkbox') return 'MULTI_SELECT';
  if (norm === 'foto' || norm === 'imagen' || norm === 'photo' || norm === 'image') return 'PHOTO';
  if (norm === 'archivo' || norm === 'file' || norm === 'adjunto' || norm === 'documento') return 'FILE';
  return '';
}

function resolveRequired(raw: string): boolean {
  const norm = normalizeText(raw);
  return (
    norm === 'si' ||
    norm === 'true' ||
    norm === '1' ||
    norm === 'x' ||
    norm === 'yes' ||
    norm === 'obligatoria' ||
    norm === 'obligatorio'
  );
}

export function parseSpreadsheetRows(
  rawText: string,
  assignableUsers: readonly ProjectCrewMember[],
): ParsedBulkRowDraft[] {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) {
    return [];
  }

  const delimiter = detectDelimiter(lines);
  const rows = lines.map((line) => splitDelimitedLine(line, delimiter));
  const startIndex = isHeaderRow(rows[0]) ? 1 : 0;

  const parsed: ParsedBulkRowDraft[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const cells = rows[i];
    const title = (cells[0] ?? '').trim();
    const assigneeRaw = (cells[1] ?? '').trim();
    const priorityRaw = (cells[2] ?? '').trim();
    const dueDate = (cells[3] ?? '').trim();
    const questionLabel = (cells[4] ?? '').trim();
    const typeRaw = (cells[5] ?? '').trim();
    const configRaw = (cells[6] ?? '').trim();
    const requiredRaw = (cells[7] ?? '').trim();

    if (!title && !assigneeRaw && !questionLabel) {
      continue;
    }

    const assignedToUserId = resolveAssigneeUserId(assigneeRaw, assignableUsers);
    const questionType = resolveFieldType(typeRaw);
    const normCfg = normalizeText(configRaw);

    let dateMode: 'manual' | 'auto' = 'manual';
    let multiline = false;
    let optionsText = '';

    if (questionType === 'DATE') {
      dateMode =
        normCfg === 'auto' || normCfg.includes('automatic') ? 'auto' : 'manual';
    } else if (questionType === 'TEXT') {
      multiline =
        normCfg === 'multiline' ||
        normCfg.includes('multilinea') ||
        normCfg.includes('parrafo');
    } else if (
      questionType === 'SINGLE_SELECT' ||
      questionType === 'MULTI_SELECT'
    ) {
      optionsText = configRaw;
    }

    parsed.push({
      title,
      assignedToUserId,
      unmatchedAssigneeRaw: assigneeRaw && !assignedToUserId ? assigneeRaw : '',
      priority: resolvePriority(priorityRaw),
      dueDate,
      questionLabel,
      questionType,
      dateMode,
      multiline,
      optionsText,
      required: resolveRequired(requiredRaw),
    });
  }

  return parsed;
}
