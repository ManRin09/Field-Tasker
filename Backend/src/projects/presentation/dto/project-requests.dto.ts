import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type {
  CreateProjectInputDto,
  CreateProjectTaskInputDto,
  UpdateProjectInputDto,
  UpdateTaskStatusInputDto,
  UploadEvidenceInputDto,
} from '../../application/dto/project.dto.js';
import type {
  ProjectStatus,
  ProjectTaskStatus,
} from '../../domain/entities/project.entity.js';

const PROJECT_STATUSES: readonly ProjectStatus[] = [
  'ACTIVE',
  'PAUSED',
  'COMPLETED',
];
const TASK_STATUSES: readonly ProjectTaskStatus[] = [
  'PENDING',
  'IN_PROGRESS',
  'COMPLETED',
];
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export class CreateProjectRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre del proyecto es obligatorio.' })
  @MaxLength(160)
  name: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre del cliente es obligatorio.' })
  @MaxLength(160)
  clientName: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(1000)
  description?: string;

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

  toApplicationDto(): CreateProjectInputDto {
    return {
      name: this.name,
      clientName: this.clientName,
      description: this.description,
      address: this.address,
      city: this.city,
      country: this.country,
      referenceNotes: this.referenceNotes,
    };
  }
}

export class UpdateProjectRequestDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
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
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn(PROJECT_STATUSES)
  status?: ProjectStatus;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  referenceNotes?: string;

  toApplicationDto(): UpdateProjectInputDto {
    return {
      name: this.name,
      clientName: this.clientName,
      description: this.description,
      status: this.status,
      address: this.address,
      city: this.city,
      country: this.country,
      referenceNotes: this.referenceNotes,
    };
  }
}

export class CreateProjectTaskRequestDto {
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
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  assignedToUserId?: string;

  toApplicationDto(): CreateProjectTaskInputDto {
    return {
      title: this.title,
      description: this.description,
      assignedToUserId: this.assignedToUserId,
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
    message: 'El archivo excede el límite máximo de 10 MB.',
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
