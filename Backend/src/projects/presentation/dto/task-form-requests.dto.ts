import { Transform, Type } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type {
  BulkCreateProjectTasksInputDto,
  CreateProjectTaskInputDto,
  ListProjectTasksInputDto,
  UpdateProjectTaskInputDto,
} from '../../application/dto/project.dto.js';
import type {
  ProjectTaskStatus,
  TaskFormFieldType,
  TaskPriority,
} from '../../domain/entities/project.entity.js';
import {
  TASK_FORM_FIELD_TYPES,
  type RawTaskFormFieldInput,
} from '../../domain/validators/task-form.validator.js';
import { TaskFormValidationError } from '../../domain/errors/project-domain.errors.js';

const TASK_STATUSES: readonly ProjectTaskStatus[] = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
];

const TASK_PRIORITIES: readonly TaskPriority[] = [
  'LOW',
  'MEDIUM',
  'HIGH',
  'URGENT',
];

export class TaskFormFieldRequestDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsUUID('all', { message: 'El id del campo debe ser un UUID válido.' })
  id?: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'La pregunta (label) es obligatoria.' })
  @MaxLength(200)
  label: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  order?: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(TASK_FORM_FIELD_TYPES, {
    message:
      'El tipo de campo debe ser DATE, TIME, TEXT, INTEGER, DECIMAL, SINGLE_SELECT, MULTI_SELECT, PHOTO o FILE.',
  })
  type: TaskFormFieldType;

  @IsOptional()
  @IsObject({ message: 'La configuración (config) debe ser un objeto JSON.' })
  config?: Record<string, unknown> | null;

  toRawInput(): RawTaskFormFieldInput {
    return {
      id: this.id,
      label: this.label,
      description: this.description,
      required: this.required,
      order: this.order,
      type: this.type,
      config: this.config ?? null,
    };
  }
}

export class CreateTaskWithFormRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El título de la tarea es obligatorio.' })
  @MaxLength(200)
  title: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(TASK_STATUSES, {
    message: 'El estado debe ser PENDING, IN_PROGRESS o COMPLETED.',
  })
  status?: ProjectTaskStatus;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(TASK_PRIORITIES, {
    message: 'La prioridad debe ser LOW, MEDIUM, HIGH o URGENT.',
  })
  priority?: TaskPriority;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' ? null : typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(40)
  dueDate?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' ? null : typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(64)
  assignedToUserId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsUUID('all', { message: 'clientGeneratedId debe ser un UUID válido.' })
  clientGeneratedId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TaskFormFieldRequestDto)
  fields?: TaskFormFieldRequestDto[];

  toApplicationDto(): CreateProjectTaskInputDto {
    return {
      title: this.title,
      description: this.description,
      status: this.status,
      priority: this.priority,
      dueDate: this.dueDate,
      assignedToUserId: this.assignedToUserId,
      clientGeneratedId: this.clientGeneratedId,
      fields: this.fields?.map((field) => field.toRawInput()),
    };
  }
}

export class BulkCreateProjectTasksRequestDto {
  @IsArray({ message: 'El campo tasks debe ser un arreglo de tareas.' })
  @ArrayMinSize(1, { message: 'Debes incluir al menos una tarea en el lote.' })
  @ArrayMaxSize(200, {
    message: 'Un lote no puede superar 200 tareas simultáneas.',
  })
  @ValidateNested({ each: true })
  @Type(() => CreateTaskWithFormRequestDto)
  tasks: CreateTaskWithFormRequestDto[];

  @IsOptional()
  @IsBoolean({ message: 'skipInvalidRows debe ser booleano.' })
  skipInvalidRows?: boolean;

  toApplicationDto(): BulkCreateProjectTasksInputDto {
    return {
      tasks: this.tasks.map((task) => task.toApplicationDto()),
      skipInvalidRows: this.skipInvalidRows === true,
    };
  }
}

export class UpdateProjectTaskRequestDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El título de la tarea no puede quedar vacío.' })
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(TASK_STATUSES, {
    message: 'El estado debe ser PENDING, IN_PROGRESS o COMPLETED.',
  })
  status?: ProjectTaskStatus;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(TASK_PRIORITIES, {
    message: 'La prioridad debe ser LOW, MEDIUM, HIGH o URGENT.',
  })
  priority?: TaskPriority;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' ? null : typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(40)
  dueDate?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' ? null : typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(64)
  assignedToUserId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsUUID('all', { message: 'clientGeneratedId debe ser un UUID válido.' })
  clientGeneratedId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TaskFormFieldRequestDto)
  fields?: TaskFormFieldRequestDto[];

  toApplicationDto(): UpdateProjectTaskInputDto {
    return {
      ...(this.title !== undefined ? { title: this.title } : {}),
      ...(this.description !== undefined
        ? { description: this.description }
        : {}),
      ...(this.status !== undefined ? { status: this.status } : {}),
      ...(this.priority !== undefined ? { priority: this.priority } : {}),
      ...(this.dueDate !== undefined ? { dueDate: this.dueDate } : {}),
      ...(this.assignedToUserId !== undefined
        ? { assignedToUserId: this.assignedToUserId }
        : {}),
      ...(this.clientGeneratedId !== undefined
        ? { clientGeneratedId: this.clientGeneratedId }
        : {}),
      ...(this.fields !== undefined
        ? { fields: this.fields.map((field) => field.toRawInput()) }
        : {}),
    };
  }
}

export class ListProjectTasksQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value.trim().toUpperCase() || undefined
      : undefined,
  )
  @IsIn(TASK_STATUSES, {
    message: 'El filtro status debe ser PENDING, IN_PROGRESS o COMPLETED.',
  })
  status?: ProjectTaskStatus;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : undefined,
  )
  @IsString()
  @MaxLength(64)
  assignedToUserId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : undefined,
  )
  @IsString()
  @MaxLength(160)
  search?: string;

  toApplicationDto(): ListProjectTasksInputDto {
    return {
      ...(this.status ? { status: this.status } : {}),
      ...(this.assignedToUserId
        ? { assignedToUserId: this.assignedToUserId }
        : {}),
      ...(this.search ? { search: this.search } : {}),
    };
  }
}

export class CreateTaskSubmissionRequestDto {
  @IsOptional()
  @Allow()
  answers?: string | Record<string, unknown>;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(2000)
  notes?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsUUID('all', { message: 'clientGeneratedId debe ser un UUID válido.' })
  clientGeneratedId?: string;
}

export function parseSubmissionAnswers(
  raw: string | Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (raw === undefined || raw === null) {
    return {};
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return {};
    }
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        throw new TaskFormValidationError(
          'El campo answers debe ser un objeto JSON válido.',
        );
      }
      return parsed as Record<string, unknown>;
    } catch (error) {
      if (error instanceof TaskFormValidationError) {
        throw error;
      }
      throw new TaskFormValidationError(
        'El campo answers contiene JSON inválido.',
      );
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw;
  }
  throw new TaskFormValidationError(
    'El campo answers debe ser un objeto JSON válido.',
  );
}
