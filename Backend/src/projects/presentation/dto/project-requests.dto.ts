import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateBy,
} from 'class-validator';
import { getUploadSafetyMaxBytes } from '../../../storage/domain/constants/storage-policy.constants.js';
import { normalizeUserRole } from '../../../core/utils/role-normalizer.util.js';
import type {
  CreateProjectInputDto,
  JoinProjectByInviteInputDto,
  ListProjectsInputDto,
  ReportMemberLocationInputDto,
  SubmitTaskFormResponseInputDto,
  UpdateProjectInputDto,
  UpdateTaskStatusInputDto,
  UploadEvidenceInputDto,
} from '../../application/dto/project.dto.js';
import type {
  ProjectStatus,
  ProjectTaskStatus,
  TaskFormAnswerValue,
} from '../../domain/entities/project.entity.js';

const PROJECT_STATUSES: readonly ProjectStatus[] = [
  'ACTIVE',
  'PENDING_SIGNATURE',
  'PAUSED',
  'COMPLETED',
];
const TASK_STATUSES: readonly ProjectTaskStatus[] = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
];
const MAX_UPLOAD_BYTES = getUploadSafetyMaxBytes();

function normalizeProjectStatusInput(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const normalized = value.trim().toLowerCase();
  if (!normalized || normalized === 'all' || normalized === 'todos') {
    return undefined;
  }
  if (normalized === 'en-ejecucion' || normalized === 'en_ejecucion') {
    return 'ACTIVE';
  }
  if (normalized === 'por-firmar' || normalized === 'por_firmar') {
    return 'PENDING_SIGNATURE';
  }
  if (normalized === 'cerrado' || normalized === 'cerrados') {
    return 'COMPLETED';
  }
  return value.trim().toUpperCase();
}

export class ListProjectsQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : undefined,
  )
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeProjectStatusInput(value),
  )
  @IsIn(PROJECT_STATUSES, {
    message:
      'El filtro de estado debe ser ACTIVE, PENDING_SIGNATURE, PAUSED o COMPLETED.',
  })
  status?: ProjectStatus;

  toApplicationDto(): ListProjectsInputDto {
    return {
      ...(this.search ? { search: this.search } : {}),
      ...(this.status ? { status: this.status } : {}),
    };
  }
}

export class CreateProjectRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre del proyecto es obligatorio.' })
  @MaxLength(160)
  name: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(160)
  clientName?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeProjectStatusInput(value),
  )
  @IsIn(PROJECT_STATUSES, {
    message:
      'El estado inicial debe ser ACTIVE, PENDING_SIGNATURE, PAUSED o COMPLETED.',
  })
  status?: ProjectStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  country?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(400)
  referenceNotes?: string;

  @IsOptional()
  @IsBoolean({ message: 'projectLocationEnabled debe ser booleano.' })
  projectLocationEnabled?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === null || value === undefined ? null : Number(value),
  )
  @IsNumber({}, { message: 'projectLatitude debe ser un número válido.' })
  @Min(-90, { message: 'projectLatitude debe estar entre -90 y 90.' })
  @Max(90, { message: 'projectLatitude debe estar entre -90 y 90.' })
  projectLatitude?: number | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === null || value === undefined ? null : Number(value),
  )
  @IsNumber({}, { message: 'projectLongitude debe ser un número válido.' })
  @Min(-180, { message: 'projectLongitude debe estar entre -180 y 180.' })
  @Max(180, { message: 'projectLongitude debe estar entre -180 y 180.' })
  projectLongitude?: number | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(250)
  projectAddress?: string;

  toApplicationDto(): CreateProjectInputDto {
    return {
      name: this.name,
      clientName: this.clientName,
      description: this.description,
      status: this.status,
      progressPercent: this.progressPercent,
      address: this.address,
      city: this.city,
      country: this.country,
      referenceNotes: this.referenceNotes,
      projectLocationEnabled: this.projectLocationEnabled,
      projectLatitude: this.projectLatitude,
      projectLongitude: this.projectLongitude,
      projectAddress: this.projectAddress,
    };
  }
}

export class UpdateProjectRequestDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre del proyecto no puede quedar vacío.' })
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(160)
  clientName?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeProjectStatusInput(value),
  )
  @IsIn(PROJECT_STATUSES, {
    message:
      'El estado debe ser ACTIVE, PENDING_SIGNATURE, PAUSED o COMPLETED.',
  })
  status?: ProjectStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  progressPercent?: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(100)
  country?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(400)
  referenceNotes?: string;

  @IsOptional()
  @IsBoolean({ message: 'fileLimitEnabled debe ser booleano.' })
  fileLimitEnabled?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === null || value === undefined ? null : Number(value),
  )
  @IsNumber({}, { message: 'fileMaxSizeMb debe ser un número válido.' })
  @Min(0.01, { message: 'fileMaxSizeMb debe ser mayor a 0 MB.' })
  @Max(10240, { message: 'fileMaxSizeMb no puede superar 10240 MB.' })
  fileMaxSizeMb?: number | null;

  @IsOptional()
  @IsBoolean({ message: 'photoLimitEnabled debe ser booleano.' })
  photoLimitEnabled?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === null || value === undefined ? null : Number(value),
  )
  @IsNumber({}, { message: 'photoMaxSizeMb debe ser un número válido.' })
  @Min(0.01, { message: 'photoMaxSizeMb debe ser mayor a 0 MB.' })
  @Max(10240, { message: 'photoMaxSizeMb no puede superar 10240 MB.' })
  photoMaxSizeMb?: number | null;

  @IsOptional()
  @IsBoolean({ message: 'projectLocationEnabled debe ser booleano.' })
  projectLocationEnabled?: boolean;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === null || value === undefined ? null : Number(value),
  )
  @IsNumber({}, { message: 'projectLatitude debe ser un número válido.' })
  @Min(-90, { message: 'projectLatitude debe estar entre -90 y 90.' })
  @Max(90, { message: 'projectLatitude debe estar entre -90 y 90.' })
  projectLatitude?: number | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === null || value === undefined ? null : Number(value),
  )
  @IsNumber({}, { message: 'projectLongitude debe ser un número válido.' })
  @Min(-180, { message: 'projectLongitude debe estar entre -180 y 180.' })
  @Max(180, { message: 'projectLongitude debe estar entre -180 y 180.' })
  projectLongitude?: number | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(250)
  projectAddress?: string;

  @IsOptional()
  @IsBoolean({ message: 'teamLocationTrackingEnabled debe ser booleano.' })
  teamLocationTrackingEnabled?: boolean;

  toApplicationDto(): UpdateProjectInputDto {
    return {
      ...(this.name !== undefined ? { name: this.name } : {}),
      ...(this.clientName !== undefined
        ? { clientName: this.clientName }
        : {}),
      ...(this.description !== undefined
        ? { description: this.description }
        : {}),
      ...(this.status !== undefined ? { status: this.status } : {}),
      ...(this.progressPercent !== undefined
        ? { progressPercent: this.progressPercent }
        : {}),
      ...(this.address !== undefined ? { address: this.address } : {}),
      ...(this.city !== undefined ? { city: this.city } : {}),
      ...(this.country !== undefined ? { country: this.country } : {}),
      ...(this.referenceNotes !== undefined
        ? { referenceNotes: this.referenceNotes }
        : {}),
      ...(this.fileLimitEnabled !== undefined
        ? { fileLimitEnabled: this.fileLimitEnabled }
        : {}),
      ...(this.fileMaxSizeMb !== undefined
        ? { fileMaxSizeMb: this.fileMaxSizeMb }
        : {}),
      ...(this.photoLimitEnabled !== undefined
        ? { photoLimitEnabled: this.photoLimitEnabled }
        : {}),
      ...(this.photoMaxSizeMb !== undefined
        ? { photoMaxSizeMb: this.photoMaxSizeMb }
        : {}),
      ...(this.projectLocationEnabled !== undefined
        ? { projectLocationEnabled: this.projectLocationEnabled }
        : {}),
      ...(this.projectLatitude !== undefined
        ? { projectLatitude: this.projectLatitude }
        : {}),
      ...(this.projectLongitude !== undefined
        ? { projectLongitude: this.projectLongitude }
        : {}),
      ...(this.projectAddress !== undefined
        ? { projectAddress: this.projectAddress }
        : {}),
      ...(this.teamLocationTrackingEnabled !== undefined
        ? { teamLocationTrackingEnabled: this.teamLocationTrackingEnabled }
        : {}),
    };
  }
}

export {
  CreateTaskWithFormRequestDto as CreateProjectTaskRequestDto,
  ListProjectTasksQueryDto,
  UpdateProjectTaskRequestDto,
  CreateTaskSubmissionRequestDto,
} from './task-form-requests.dto.js';
import { CreateTaskWithFormRequestDto } from './task-form-requests.dto.js';

export class ListTasksQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : undefined,
  )
  @IsString()
  @MaxLength(64)
  projectId?: string;
}

export class CreateTaskStandaloneRequestDto extends CreateTaskWithFormRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El identificador del proyecto es obligatorio.' })
  @MaxLength(64)
  projectId: string;
}

function isValidFormAnswersRecord(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0 || entries.length > 50) {
    return false;
  }
  return entries.every(([key, fieldValue]) => {
    if (key.trim().length === 0 || key.length > 100) {
      return false;
    }
    return (
      typeof fieldValue === 'string' ||
      (typeof fieldValue === 'number' && Number.isFinite(fieldValue)) ||
      typeof fieldValue === 'boolean'
    );
  });
}

export class SubmitTaskFormResponseRequestDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(160)
  formName?: string;

  @IsObject({
    message: 'Las respuestas del formulario deben enviarse como objeto JSON.',
  })
  @ValidateBy({
    name: 'validFormAnswers',
    validator: {
      validate: (value: unknown) => isValidFormAnswersRecord(value),
      defaultMessage: () =>
        'El formulario debe incluir al menos una respuesta válida (texto, número o booleano).',
    },
  })
  answers: Record<string, TaskFormAnswerValue>;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(1000)
  notes?: string;

  toApplicationDto(): SubmitTaskFormResponseInputDto {
    return {
      formName: this.formName,
      answers: this.answers,
      notes: this.notes,
    };
  }
}

export class UpdateTaskStatusRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(TASK_STATUSES, {
    message: 'El estado debe ser PENDING, IN_PROGRESS o COMPLETED.',
  })
  status: ProjectTaskStatus;

  toApplicationDto(): UpdateTaskStatusInputDto {
    return { status: this.status };
  }
}

export class UploadEvidenceRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El título de la evidencia es obligatorio.' })
  @MaxLength(160)
  title: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  fileName: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsIn(['image/webp', 'image/jpeg', 'image/png', 'application/pdf'], {
    message: 'Solo se permiten evidencias en formato WEBP, JPG, PNG o PDF.',
  })
  mimeType: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_UPLOAD_BYTES, {
    message:
      'El archivo excede el límite técnico de seguridad configurado en el servidor.',
  })
  sizeBytes: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  taskId?: string;

  toApplicationDto(): UploadEvidenceInputDto {
    return {
      title: this.title,
      fileName: this.fileName,
      mimeType: this.mimeType,
      sizeBytes: this.sizeBytes,
      taskId: this.taskId,
    };
  }
}

export class JoinProjectByInviteRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({
    message:
      'El código QR, placa de 6 dígitos o enlace de invitación es obligatorio.',
  })
  @MaxLength(300)
  inviteCode: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre completo es obligatorio.' })
  @MaxLength(160)
  fullName: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Debe proporcionar un correo electrónico válido.' })
  @MaxLength(255)
  email: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El teléfono de contacto es obligatorio.' })
  @MaxLength(40)
  phone: string;

  @IsString()
  @MinLength(8, {
    message: 'La contraseña debe tener al menos 8 caracteres.',
  })
  @MaxLength(128)
  password: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    const normalized = normalizeUserRole(value);
    return normalized ?? value;
  })
  @IsIn(['TECH', 'SUPERVISOR'], {
    message:
      'Las invitaciones de proyecto solo permiten los roles TECH o SUPERVISOR.',
  })
  role?: 'TECH' | 'SUPERVISOR';

  toApplicationDto(): JoinProjectByInviteInputDto {
    return {
      inviteCode: this.inviteCode,
      fullName: this.fullName,
      email: this.email,
      phone: this.phone,
      password: this.password,
      role: this.role,
    };
  }
}

export class UpdateProjectMemberRoleRequestDto {
  @Transform(({ value }: { value: unknown }) => {
    const normalized = normalizeUserRole(value);
    return normalized ?? value;
  })
  @IsIn(['TECH', 'SUPERVISOR'], {
    message:
      'Solo se permite asignar los roles TECH o SUPERVISOR a un miembro del proyecto.',
  })
  role: 'TECH' | 'SUPERVISOR';

  toApplicationDto(): { readonly role: 'TECH' | 'SUPERVISOR' } {
    return { role: this.role };
  }
}

export class UpdateProjectMemberActiveRequestDto {
  @IsBoolean({
    message: 'isActive debe ser un valor booleano (true o false).',
  })
  isActive: boolean;

  toApplicationDto(): { readonly isActive: boolean } {
    return { isActive: this.isActive };
  }
}

export class ReportMemberLocationRequestDto {
  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsNumber({}, { message: 'latitude debe ser un número válido.' })
  @Min(-90, { message: 'latitude debe estar entre -90 y 90.' })
  @Max(90, { message: 'latitude debe estar entre -90 y 90.' })
  latitude: number;

  @Transform(({ value }: { value: unknown }) => Number(value))
  @IsNumber({}, { message: 'longitude debe ser un número válido.' })
  @Min(-180, { message: 'longitude debe estar entre -180 y 180.' })
  @Max(180, { message: 'longitude debe estar entre -180 y 180.' })
  longitude: number;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === null || value === undefined ? null : Number(value),
  )
  @IsNumber({}, { message: 'accuracy debe ser un número válido.' })
  @Min(0, { message: 'accuracy no puede ser negativo.' })
  accuracy?: number | null;

  toApplicationDto(): ReportMemberLocationInputDto {
    return {
      latitude: this.latitude,
      longitude: this.longitude,
      accuracy: this.accuracy ?? null,
    };
  }
}
