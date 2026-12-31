import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { MAX_FOLDER_NAME_LENGTH } from '../../domain/constants/actas-documents.constants.js';

function normalizeOptionalNullableId(value: unknown): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') {
      return null;
    }
    return trimmed;
  }
  return value as string;
}

function normalizeOptionalBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    return lower === 'true' || lower === '1';
  }
  return false;
}

export class ListFoldersQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  parentId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  projectId?: string | null;
}

export class CreateFolderRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la carpeta es obligatorio.' })
  @MaxLength(MAX_FOLDER_NAME_LENGTH)
  name!: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @IsNotEmpty()
  parentId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @IsNotEmpty()
  projectId?: string | null;
}

export class UpdateFolderRequestDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la carpeta no puede quedar vacío.' })
  @MaxLength(MAX_FOLDER_NAME_LENGTH)
  name?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @IsNotEmpty()
  parentId?: string | null;
}

export class DeleteFolderQueryDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalBoolean(value),
  )
  recursive?: boolean;
}

export class UploadFilesBodyDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @IsNotEmpty()
  folderId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @IsNotEmpty()
  projectId?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @IsNotEmpty()
  taskId?: string | null;
}

export class RenameFileRequestDto {
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El título del archivo no puede quedar vacío.' })
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  originalName?: string;
}

export class MoveFileRequestDto {
  @Transform(({ value }: { value: unknown }) =>
    normalizeOptionalNullableId(value),
  )
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @IsNotEmpty()
  folderId!: string | null;
}
