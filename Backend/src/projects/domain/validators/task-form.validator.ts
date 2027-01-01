import { randomUUID } from 'node:crypto';
import * as path from 'node:path';
import type {
  TaskFormFieldConfig,
  TaskFormFieldDefinition,
  TaskFormFieldType,
} from '../entities/project.entity.js';
import { TaskFormValidationError } from '../errors/project-domain.errors.js';

export const TASK_FORM_FIELD_TYPES: readonly TaskFormFieldType[] = [
  'DATE',
  'TIME',
  'TEXT',
  'INTEGER',
  'DECIMAL',
  'SINGLE_SELECT',
  'MULTI_SELECT',
  'PHOTO',
  'FILE',
];

export const ALLOWED_PHOTO_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_PHOTO_EXTENSIONS: ReadonlySet<string> = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
]);

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_ONLY_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const INTEGER_STRING_REGEX = /^-?\d+$/;
const DECIMAL_STRING_REGEX = /^-?\d+(\.\d+)?$/;

export interface RawTaskFormFieldInput {
  readonly id?: string;
  readonly label: string;
  readonly description?: string;
  readonly required?: boolean;
  readonly order?: number;
  readonly type: TaskFormFieldType;
  readonly config?: Record<string, unknown> | null;
}

export interface IncomingSubmissionFile {
  readonly fieldname: string;
  readonly originalName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
  readonly tempFilePath?: string;
  readonly buffer?: Buffer;
}

export interface SubmissionValidationOptions {
  readonly safetyMaxBytes: number;
  readonly perFileMaxBytes?: number | null;
  readonly fileMaxBytes?: number | null;
  readonly photoMaxBytes?: number | null;
}

export interface ValidatedSubmissionFile extends IncomingSubmissionFile {
  readonly fieldId: string;
  readonly fieldType: 'PHOTO' | 'FILE';
}

export interface ValidatedTaskSubmissionResult {
  readonly normalizedAnswers: Record<string, unknown>;
  readonly validatedFilesByField: Map<string, ValidatedSubmissionFile[]>;
  readonly validatedFiles: ValidatedSubmissionFile[];
  readonly totalFileBytes: number;
}

export function isValidIsoDateOnly(value: string): boolean {
  if (!DATE_ONLY_REGEX.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isValidTimeOnly(value: string): boolean {
  return TIME_ONLY_REGEX.test(value);
}

function normalizeOptions(
  rawOptions: unknown,
  fieldLabel: string,
): readonly string[] {
  if (!Array.isArray(rawOptions)) {
    throw new TaskFormValidationError(
      `El campo "${fieldLabel}" requiere una lista de opciones (config.options) con mínimo 2 elementos.`,
    );
  }
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of rawOptions) {
    if (typeof item !== 'string') {
      throw new TaskFormValidationError(
        `Todas las opciones del campo "${fieldLabel}" deben ser texto.`,
      );
    }
    const trimmed = item.trim();
    if (!trimmed) {
      continue;
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(trimmed);
    }
  }
  if (normalized.length < 2) {
    throw new TaskFormValidationError(
      `El campo "${fieldLabel}" debe tener al menos 2 opciones válidas y distintas.`,
    );
  }
  if (normalized.length > 100) {
    throw new TaskFormValidationError(
      `El campo "${fieldLabel}" no puede exceder 100 opciones.`,
    );
  }
  return normalized;
}

function normalizeFieldConfig(
  type: TaskFormFieldType,
  rawConfig: Record<string, unknown> | null | undefined,
  fieldLabel: string,
): TaskFormFieldConfig {
  const cfg = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};

  switch (type) {
    case 'DATE': {
      const mode = cfg['dateMode'] ?? 'manual';
      if (mode !== 'manual' && mode !== 'auto') {
        throw new TaskFormValidationError(
          `El campo de fecha "${fieldLabel}" solo admite dateMode "manual" o "auto".`,
        );
      }
      return { dateMode: mode };
    }
    case 'TEXT': {
      const multiline = cfg['multiline'] ?? false;
      if (typeof multiline !== 'boolean') {
        throw new TaskFormValidationError(
          `config.multiline en "${fieldLabel}" debe ser booleano.`,
        );
      }
      return { multiline };
    }
    case 'TIME':
    case 'INTEGER':
    case 'DECIMAL':
      return {};
    case 'SINGLE_SELECT':
    case 'MULTI_SELECT': {
      const options = normalizeOptions(cfg['options'], fieldLabel);
      return { options };
    }
    case 'PHOTO':
    case 'FILE': {
      const multiple = cfg['multiple'] ?? false;
      if (typeof multiple !== 'boolean') {
        throw new TaskFormValidationError(
          `config.multiple en "${fieldLabel}" debe ser booleano.`,
        );
      }
      const rawMaxFiles = cfg['maxFiles'];
      let maxFiles = multiple ? 5 : 1;
      if (rawMaxFiles !== undefined) {
        if (
          typeof rawMaxFiles !== 'number' ||
          !Number.isInteger(rawMaxFiles) ||
          rawMaxFiles < 1 ||
          rawMaxFiles > 10
        ) {
          throw new TaskFormValidationError(
            `config.maxFiles en "${fieldLabel}" debe ser un entero entre 1 y 10.`,
          );
        }
        maxFiles = multiple ? rawMaxFiles : Math.min(rawMaxFiles, 1);
      }
      return { multiple, maxFiles };
    }
  }
}

export function validateAndNormalizeFormFields(
  rawFields: readonly RawTaskFormFieldInput[] | undefined,
): TaskFormFieldDefinition[] {
  if (!rawFields || rawFields.length === 0) {
    return [];
  }

  if (rawFields.length > 100) {
    throw new TaskFormValidationError(
      'Un formulario de tarea no puede tener más de 100 campos.',
    );
  }

  const seenIds = new Set<string>();
  const normalized: TaskFormFieldDefinition[] = [];

  for (let index = 0; index < rawFields.length; index++) {
    const raw = rawFields[index];
    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    if (!label) {
      throw new TaskFormValidationError(
        `La pregunta #${index + 1} debe tener una etiqueta (label) obligatoria.`,
      );
    }
    if (label.length > 200) {
      throw new TaskFormValidationError(
        `La etiqueta de la pregunta "${label.slice(0, 40)}..." excede 200 caracteres.`,
      );
    }

    const description =
      typeof raw.description === 'string' ? raw.description.trim() : '';
    if (description.length > 500) {
      throw new TaskFormValidationError(
        `La descripción del campo "${label}" excede 500 caracteres.`,
      );
    }

    if (!TASK_FORM_FIELD_TYPES.includes(raw.type)) {
      throw new TaskFormValidationError(
        `Tipo de campo no soportado "${String(raw.type)}" en "${label}".`,
      );
    }

    let fieldId: string;
    if (raw.id !== undefined && raw.id !== null && String(raw.id).trim() !== '') {
      const candidate = String(raw.id).trim();
      if (!UUID_REGEX.test(candidate)) {
        throw new TaskFormValidationError(
          `El id del campo "${label}" debe ser un UUID válido.`,
        );
      }
      fieldId = candidate.toLowerCase();
    } else {
      fieldId = randomUUID();
    }

    if (seenIds.has(fieldId)) {
      throw new TaskFormValidationError(
        `El id de campo "${fieldId}" está duplicado en el formulario.`,
      );
    }
    seenIds.add(fieldId);

    const required = raw.required ?? false;
    if (typeof required !== 'boolean') {
      throw new TaskFormValidationError(
        `La propiedad required del campo "${label}" debe ser booleana.`,
      );
    }

    const order = raw.order ?? index;
    if (typeof order !== 'number' || !Number.isInteger(order) || order < 0) {
      throw new TaskFormValidationError(
        `El orden (order) del campo "${label}" debe ser un entero mayor o igual a 0.`,
      );
    }

    const config = normalizeFieldConfig(raw.type, raw.config, label);

    normalized.push({
      id: fieldId,
      label,
      description,
      required,
      order,
      type: raw.type,
      config,
    });
  }

  return normalized.sort((a, b) => a.order - b.order);
}

function resolveFileFieldId(fieldname: string): string {
  const trimmed = fieldname.trim();
  return trimmed.startsWith('field_') ? trimmed.slice('field_'.length) : trimmed;
}

function isEmptyAnswer(value: unknown): boolean {
  if (value === undefined || value === null) {
    return true;
  }
  if (typeof value === 'string') {
    return value.trim().length === 0;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  return false;
}

export function validateTaskSubmission(
  fields: readonly TaskFormFieldDefinition[],
  rawAnswers: Readonly<Record<string, unknown>> | undefined,
  uploadedFiles: readonly IncomingSubmissionFile[],
  maxUploadBytesOrOptions: number | SubmissionValidationOptions,
): ValidatedTaskSubmissionResult {
  const safetyMaxBytes =
    typeof maxUploadBytesOrOptions === 'number'
      ? maxUploadBytesOrOptions
      : maxUploadBytesOrOptions.safetyMaxBytes;
  const legacyPerFileMaxBytes =
    typeof maxUploadBytesOrOptions === 'number'
      ? null
      : maxUploadBytesOrOptions.perFileMaxBytes ?? null;
  const fileMaxBytes =
    typeof maxUploadBytesOrOptions === 'number'
      ? null
      : maxUploadBytesOrOptions.fileMaxBytes ?? legacyPerFileMaxBytes;
  const photoMaxBytes =
    typeof maxUploadBytesOrOptions === 'number'
      ? null
      : maxUploadBytesOrOptions.photoMaxBytes ?? legacyPerFileMaxBytes;

  const answersInput =
    rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers)
      ? rawAnswers
      : {};

  const fieldMap = new Map<string, TaskFormFieldDefinition>();
  for (const field of fields) {
    fieldMap.set(field.id, field);
  }

  const validatedFilesByField = new Map<string, ValidatedSubmissionFile[]>();
  const validatedFiles: ValidatedSubmissionFile[] = [];
  let totalFileBytes = 0;

  for (const file of uploadedFiles) {
    const fieldId = resolveFileFieldId(file.fieldname);
    const matchedField = fieldMap.get(fieldId);
    if (!matchedField) {
      throw new TaskFormValidationError(
        `El archivo "${file.originalName}" no corresponde a ningún campo del formulario.`,
      );
    }
    if (matchedField.type !== 'PHOTO' && matchedField.type !== 'FILE') {
      throw new TaskFormValidationError(
        `El campo "${matchedField.label}" no admite archivos adjuntos.`,
      );
    }
    if (file.sizeBytes <= 0 || file.sizeBytes > safetyMaxBytes) {
      const safetyMb = Math.round((safetyMaxBytes / (1024 * 1024)) * 10) / 10;
      throw new TaskFormValidationError(
        `El archivo "${file.originalName}" está vacío o supera el límite técnico de seguridad (${safetyMb} MB).`,
      );
    }

    const effectiveMaxBytes =
      matchedField.type === 'PHOTO' ? photoMaxBytes : fileMaxBytes;
    if (
      effectiveMaxBytes !== null &&
      effectiveMaxBytes > 0 &&
      file.sizeBytes > effectiveMaxBytes
    ) {
      const limitMb = Math.round((effectiveMaxBytes / (1024 * 1024)) * 100) / 100;
      throw new TaskFormValidationError(
        matchedField.type === 'PHOTO'
          ? `La foto "${file.originalName}" excede el límite máximo configurado para fotos (${limitMb} MB).`
          : `El archivo "${file.originalName}" excede el límite máximo configurado para archivos (${limitMb} MB).`,
      );
    }

    if (matchedField.type === 'PHOTO') {
      const normalizedMime = file.mimeType.trim().toLowerCase();
      const ext = path.extname(file.originalName).trim().toLowerCase();
      if (
        !ALLOWED_PHOTO_MIME_TYPES.has(normalizedMime) ||
        !ALLOWED_PHOTO_EXTENSIONS.has(ext)
      ) {
        throw new TaskFormValidationError(
          `El campo de foto "${matchedField.label}" solo admite imágenes .jpg, .jpeg, .png o .webp. Archivo rechazado: "${file.originalName}" (${file.mimeType || 'desconocido'}).`,
        );
      }
    }

    const validatedFile: ValidatedSubmissionFile = {
      ...file,
      fieldId: matchedField.id,
      fieldType: matchedField.type,
    };

    const existing = validatedFilesByField.get(matchedField.id) ?? [];
    existing.push(validatedFile);
    validatedFilesByField.set(matchedField.id, existing);
    validatedFiles.push(validatedFile);
    totalFileBytes += file.sizeBytes;
  }

  const normalizedAnswers: Record<string, unknown> = {};

  for (const field of fields) {
    const rawValue = answersInput[field.id];

    if (field.type === 'PHOTO' || field.type === 'FILE') {
      const fieldFiles = validatedFilesByField.get(field.id) ?? [];
      const multiple = field.config?.multiple === true;
      const maxFiles = field.config?.maxFiles ?? (multiple ? 5 : 1);

      if (field.required && fieldFiles.length === 0) {
        throw new TaskFormValidationError(
          `El campo obligatorio "${field.label}" requiere al menos un archivo.`,
        );
      }
      if (!multiple && fieldFiles.length > 1) {
        throw new TaskFormValidationError(
          `El campo "${field.label}" solo admite 1 archivo.`,
        );
      }
      if (fieldFiles.length > maxFiles) {
        throw new TaskFormValidationError(
          `El campo "${field.label}" permite máximo ${maxFiles} archivo(s).`,
        );
      }
      continue;
    }

    if (isEmptyAnswer(rawValue)) {
      if (field.required) {
        throw new TaskFormValidationError(
          `El campo obligatorio "${field.label}" no puede quedar vacío.`,
        );
      }
      continue;
    }

    switch (field.type) {
      case 'DATE': {
        if (typeof rawValue !== 'string') {
          throw new TaskFormValidationError(
            `El campo de fecha "${field.label}" debe enviarse en formato YYYY-MM-DD.`,
          );
        }
        const trimmed = rawValue.trim();
        if (!isValidIsoDateOnly(trimmed)) {
          throw new TaskFormValidationError(
            `El campo de fecha "${field.label}" debe tener formato válido YYYY-MM-DD (sin hora).`,
          );
        }
        normalizedAnswers[field.id] = trimmed;
        break;
      }
      case 'TIME': {
        if (typeof rawValue !== 'string') {
          throw new TaskFormValidationError(
            `El campo de hora "${field.label}" debe enviarse en formato HH:mm.`,
          );
        }
        const trimmed = rawValue.trim();
        if (!isValidTimeOnly(trimmed)) {
          throw new TaskFormValidationError(
            `El campo de hora "${field.label}" debe tener formato válido HH:mm (24h).`,
          );
        }
        normalizedAnswers[field.id] = trimmed;
        break;
      }
      case 'TEXT': {
        if (typeof rawValue !== 'string') {
          throw new TaskFormValidationError(
            `El campo de texto "${field.label}" debe ser una cadena de texto.`,
          );
        }
        const trimmed = rawValue.trim();
        if (field.required && !trimmed) {
          throw new TaskFormValidationError(
            `El campo obligatorio "${field.label}" no puede quedar vacío.`,
          );
        }
        if (trimmed.length > 5000) {
          throw new TaskFormValidationError(
            `El campo "${field.label}" excede el máximo de 5000 caracteres.`,
          );
        }
        normalizedAnswers[field.id] = trimmed;
        break;
      }
      case 'INTEGER': {
        let parsed: number;
        if (typeof rawValue === 'number') {
          if (!Number.isInteger(rawValue) || !Number.isSafeInteger(rawValue)) {
            throw new TaskFormValidationError(
              `El campo "${field.label}" solo acepta números enteros sin decimales.`,
            );
          }
          parsed = rawValue;
        } else if (typeof rawValue === 'string') {
          const trimmed = rawValue.trim();
          if (!INTEGER_STRING_REGEX.test(trimmed)) {
            throw new TaskFormValidationError(
              `El campo "${field.label}" solo acepta números enteros sin decimales ni comas.`,
            );
          }
          parsed = Number(trimmed);
          if (!Number.isSafeInteger(parsed)) {
            throw new TaskFormValidationError(
              `El número entero en "${field.label}" está fuera del rango permitido.`,
            );
          }
        } else {
          throw new TaskFormValidationError(
            `El campo "${field.label}" solo acepta números enteros válidos.`,
          );
        }
        normalizedAnswers[field.id] = parsed;
        break;
      }
      case 'DECIMAL': {
        let parsed: number;
        if (typeof rawValue === 'number') {
          if (!Number.isFinite(rawValue)) {
            throw new TaskFormValidationError(
              `El campo "${field.label}" debe contener un número decimal válido.`,
            );
          }
          parsed = rawValue;
        } else if (typeof rawValue === 'string') {
          const trimmed = rawValue.trim();
          if (!DECIMAL_STRING_REGEX.test(trimmed)) {
            throw new TaskFormValidationError(
              `El campo "${field.label}" debe ser un número entero o decimal válido (usa punto decimal).`,
            );
          }
          parsed = Number(trimmed);
          if (!Number.isFinite(parsed)) {
            throw new TaskFormValidationError(
              `El valor numérico de "${field.label}" no es válido.`,
            );
          }
        } else {
          throw new TaskFormValidationError(
            `El campo "${field.label}" debe ser un valor numérico válido.`,
          );
        }
        normalizedAnswers[field.id] = parsed;
        break;
      }
      case 'SINGLE_SELECT': {
        if (typeof rawValue !== 'string') {
          throw new TaskFormValidationError(
            `El campo "${field.label}" solo acepta una única opción seleccionada.`,
          );
        }
        const trimmed = rawValue.trim();
        const allowedOptions = field.config?.options ?? [];
        if (!allowedOptions.includes(trimmed)) {
          throw new TaskFormValidationError(
            `La opción "${trimmed}" no es válida para el campo "${field.label}".`,
          );
        }
        normalizedAnswers[field.id] = trimmed;
        break;
      }
      case 'MULTI_SELECT': {
        if (!Array.isArray(rawValue)) {
          throw new TaskFormValidationError(
            `El campo "${field.label}" debe enviarse como un arreglo de opciones.`,
          );
        }
        const allowedOptions = field.config?.options ?? [];
        const uniqueSelected: string[] = [];
        const seen = new Set<string>();
        for (const item of rawValue) {
          if (typeof item !== 'string') {
            throw new TaskFormValidationError(
              `Todas las selecciones de "${field.label}" deben ser texto.`,
            );
          }
          const trimmed = item.trim();
          if (!allowedOptions.includes(trimmed)) {
            throw new TaskFormValidationError(
              `La opción "${trimmed}" no es válida para el campo "${field.label}".`,
            );
          }
          if (!seen.has(trimmed)) {
            seen.add(trimmed);
            uniqueSelected.push(trimmed);
          }
        }
        if (field.required && uniqueSelected.length === 0) {
          throw new TaskFormValidationError(
            `El campo obligatorio "${field.label}" requiere seleccionar al menos una opción.`,
          );
        }
        normalizedAnswers[field.id] = uniqueSelected;
        break;
      }
    }
  }

  return {
    normalizedAnswers,
    validatedFilesByField,
    validatedFiles,
    totalFileBytes,
  };
}
