import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { getCurrentRequestId } from '../context/request-context.js';
import { REQUEST_ID_HEADER } from '../middlewares/request-logger.middleware.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

export interface ApiErrorResponse {
  readonly success: false;
  readonly statusCode: number;
  readonly code?: string;
  readonly limit?: string;
  readonly feature?: string;
  readonly role?: string;
  readonly isAdmin?: boolean;
  readonly expiresAt?: string | null;
  readonly reasons?: readonly unknown[];
  readonly gainedBenefits?: readonly unknown[];
  readonly lostBenefits?: readonly unknown[];
  readonly message: string | string[];
  readonly path: string;
  readonly timestamp: string;
  readonly requestId: string | null;
}

interface PrismaErrorDetails {
  readonly name: string;
  readonly code: string;
  readonly meta: unknown;
  readonly cause: unknown;
}

const PRISMA_CLIENT_INPUT_ERROR_CODES: ReadonlySet<string> = new Set([
  'P2000', // Value too long for column type
  'P2003', // Foreign key constraint failed
  'P2006', // Provided value for field is not valid
  'P2007', // Data validation error
  'P2011', // Null constraint violation
  'P2012', // Missing required value
  'P2014', // Required relation violation
]);

const SENSITIVE_META_KEYS = [
  'password',
  'passwordhash',
  'secret',
  'token',
  'authorization',
];

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<AuthenticatedRequest>();
    const response = ctx.getResponse<Response>();

    const requestId =
      request.requestId ??
      request.header(REQUEST_ID_HEADER) ??
      getCurrentRequestId() ??
      null;
    const path = request.originalUrl || request.url;
    const isProduction = process.env['NODE_ENV'] === 'production';

    const prismaDetails = this.extractPrismaDetails(exception);
    const resolved = prismaDetails
      ? this.resolvePrismaException(prismaDetails, isProduction)
      : this.resolveNonPrismaException(exception, isProduction);
    const {
      statusCode,
      message,
      code,
      limit,
      feature,
      role,
      isAdmin,
      expiresAt,
      reasons,
      gainedBenefits,
      lostBenefits,
    } = resolved;

    this.logException({
      exception,
      prismaDetails,
      request,
      path,
      requestId,
      statusCode,
    });

    const body: ApiErrorResponse = {
      success: false,
      statusCode,
      ...(code ? { code } : {}),
      ...(limit ? { limit } : {}),
      ...(feature ? { feature } : {}),
      ...(role ? { role } : {}),
      ...(isAdmin !== undefined ? { isAdmin } : {}),
      ...(expiresAt !== undefined ? { expiresAt } : {}),
      ...(reasons !== undefined ? { reasons } : {}),
      ...(gainedBenefits !== undefined ? { gainedBenefits } : {}),
      ...(lostBenefits !== undefined ? { lostBenefits } : {}),
      message,
      path,
      timestamp: new Date().toISOString(),
      requestId,
    };

    response.status(statusCode).json(body);
  }

  private logException(params: {
    exception: unknown;
    prismaDetails: PrismaErrorDetails | null;
    request: AuthenticatedRequest;
    path: string;
    requestId: string | null;
    statusCode: number;
  }): void {
    const { exception, prismaDetails, request, path, requestId, statusCode } =
      params;
    const tag = `[${requestId ?? 'no-id'}] ${request.method} ${path} -> ${statusCode}`;
    const errRecord =
      typeof exception === 'object' && exception !== null
        ? (exception as Record<string, unknown>)
        : null;
    const rawCode =
      prismaDetails?.code ??
      (typeof errRecord?.['code'] === 'string' ||
      typeof errRecord?.['code'] === 'number'
        ? String(errRecord['code'])
        : null);
    const rawMeta = prismaDetails?.meta ?? errRecord?.['meta'] ?? null;
    const errMessage =
      exception instanceof Error
        ? exception.message
        : this.safeSerialize(exception);
    const errStack = exception instanceof Error ? exception.stack : undefined;

    if (prismaDetails) {
      const redactedMeta = this.redactSensitive(prismaDetails.meta);
      const redactedCause = this.redactSensitive(prismaDetails.cause);
      const serializedMeta = this.safeSerialize(redactedMeta);
      const serializedCause = this.safeSerialize(redactedCause);
      const summary = `${tag} | Prisma ${prismaDetails.name} code=${prismaDetails.code} meta=${serializedMeta} message=${this.safeSerialize(errMessage)} cause=${serializedCause}`;

      if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
        this.logger.error(summary, errStack);
        console.error('[HttpExceptionFilter][500][Prisma]', {
          requestId,
          method: request.method,
          path,
          statusCode,
          name: prismaDetails.name,
          code: prismaDetails.code,
          meta: redactedMeta,
          cause: redactedCause,
          message: errMessage,
          stack: errStack,
        });
      } else {
        this.logger.warn(summary);
      }
      return;
    }

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const redactedMeta = this.redactSensitive(rawMeta);
      this.logger.error(
        `${tag} | code=${rawCode ?? 'UNKNOWN'} meta=${this.safeSerialize(redactedMeta)} message=${this.safeSerialize(errMessage)}`,
        errStack,
      );
      console.error('[HttpExceptionFilter][500]', {
        requestId,
        method: request.method,
        path,
        statusCode,
        code: rawCode,
        meta: redactedMeta,
        message: errMessage,
        stack: errStack,
      });
    }
  }

  private extractPrismaDetails(exception: unknown): PrismaErrorDetails | null {
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return {
        name: exception.name,
        code: exception.code,
        meta: exception.meta ?? null,
        cause: this.normalizeCause(
          (exception as Error & { cause?: unknown }).cause ??
            this.extractDriverAdapterCause(exception.meta) ??
            exception.message,
        ),
      };
    }

    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return {
        name: exception.name,
        code: exception.errorCode ?? 'INITIALIZATION_ERROR',
        meta: null,
        cause: this.normalizeCause(
          (exception as Error & { cause?: unknown }).cause ?? exception.message,
        ),
      };
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return {
        name: exception.name,
        code: 'VALIDATION_ERROR',
        meta: null,
        cause: this.normalizeCause(
          (exception as Error & { cause?: unknown }).cause ?? exception.message,
        ),
      };
    }

    if (exception instanceof Prisma.PrismaClientUnknownRequestError) {
      return {
        name: exception.name,
        code: 'UNKNOWN_REQUEST_ERROR',
        meta: null,
        cause: this.normalizeCause(
          (exception as Error & { cause?: unknown }).cause ?? exception.message,
        ),
      };
    }

    if (exception instanceof Prisma.PrismaClientRustPanicError) {
      return {
        name: exception.name,
        code: 'RUST_PANIC_ERROR',
        meta: null,
        cause: this.normalizeCause(
          (exception as Error & { cause?: unknown }).cause ?? exception.message,
        ),
      };
    }

    return null;
  }

  private resolvePrismaException(
    details: PrismaErrorDetails,
    isProduction: boolean,
  ): {
    statusCode: number;
    message: string;
    code?: string;
    limit?: string;
    feature?: string;
    role?: string;
    isAdmin?: boolean;
    expiresAt?: string | null;
    reasons?: readonly unknown[];
    gainedBenefits?: readonly unknown[];
    lostBenefits?: readonly unknown[];
  } {
    if (details.code === 'P2002') {
      const target = this.formatUniqueTarget(details.meta);
      return {
        statusCode: HttpStatus.CONFLICT,
        message:
          !isProduction && target
            ? `Conflicto de unicidad (P2002) en: ${target}.`
            : 'Ya existe un registro con los datos únicos proporcionados.',
      };
    }

    if (details.code === 'P2025') {
      return {
        statusCode: HttpStatus.NOT_FOUND,
        message: 'El recurso solicitado no fue encontrado.',
      };
    }

    if (PRISMA_CLIENT_INPUT_ERROR_CODES.has(details.code)) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: isProduction
          ? 'Los datos enviados no cumplen las restricciones de integridad.'
          : `Error de integridad en base de datos (${details.code}): ${this.summarizeCause(details.cause)}`,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: isProduction
        ? 'Error interno de base de datos.'
        : `Error de base de datos (${details.code}): ${this.summarizeCause(details.cause)}`,
    };
  }

  private resolveNonPrismaException(
    exception: unknown,
    isProduction: boolean,
  ): {
    statusCode: number;
    message: string | string[];
    code?: string;
    limit?: string;
    feature?: string;
    role?: string;
    isAdmin?: boolean;
    expiresAt?: string | null;
    reasons?: readonly unknown[];
    gainedBenefits?: readonly unknown[];
    lostBenefits?: readonly unknown[];
  } {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        return { statusCode, message: exceptionResponse };
      }

      if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const record = exceptionResponse as Record<string, unknown>;
        const rawMessage = record['message'];
        const code =
          typeof record['code'] === 'string' && record['code'].trim().length > 0
            ? record['code'].trim()
            : undefined;
        const limit =
          typeof record['limit'] === 'string' &&
          record['limit'].trim().length > 0
            ? record['limit'].trim()
            : undefined;
        const feature =
          typeof record['feature'] === 'string' &&
          record['feature'].trim().length > 0
            ? record['feature'].trim()
            : undefined;
        const role =
          typeof record['role'] === 'string' && record['role'].trim().length > 0
            ? record['role'].trim()
            : undefined;
        const isAdmin =
          typeof record['isAdmin'] === 'boolean'
            ? record['isAdmin']
            : undefined;
        const expiresAt =
          record['expiresAt'] === null ||
          typeof record['expiresAt'] === 'string'
            ? record['expiresAt']
            : undefined;
        const reasons = Array.isArray(record['reasons'])
          ? (record['reasons'] as readonly unknown[])
          : undefined;
        const gainedBenefits = Array.isArray(record['gainedBenefits'])
          ? (record['gainedBenefits'] as readonly unknown[])
          : undefined;
        const lostBenefits = Array.isArray(record['lostBenefits'])
          ? (record['lostBenefits'] as readonly unknown[])
          : undefined;

        const extras = {
          ...(code ? { code } : {}),
          ...(limit ? { limit } : {}),
          ...(feature ? { feature } : {}),
          ...(role ? { role } : {}),
          ...(isAdmin !== undefined ? { isAdmin } : {}),
          ...(expiresAt !== undefined ? { expiresAt } : {}),
          ...(reasons !== undefined ? { reasons } : {}),
          ...(gainedBenefits !== undefined ? { gainedBenefits } : {}),
          ...(lostBenefits !== undefined ? { lostBenefits } : {}),
        };

        if (typeof rawMessage === 'string' || Array.isArray(rawMessage)) {
          return {
            statusCode,
            ...extras,
            message: Array.isArray(rawMessage)
              ? rawMessage.map((item) => String(item))
              : rawMessage,
          };
        }

        return {
          statusCode,
          ...extras,
          message: exception.message,
        };
      }

      return { statusCode, message: exception.message };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message:
        !isProduction && exception instanceof Error && exception.message
          ? `Error interno del servidor: ${exception.message}`
          : 'Error interno del servidor.',
    };
  }

  private extractDriverAdapterCause(meta: unknown): unknown {
    if (typeof meta !== 'object' || meta === null) {
      return null;
    }
    const record = meta as Record<string, unknown>;
    return record['driverAdapterError'] ?? record['cause'] ?? null;
  }

  private formatUniqueTarget(meta: unknown): string | null {
    if (typeof meta !== 'object' || meta === null) {
      return null;
    }
    const target = (meta as Record<string, unknown>)['target'];
    if (Array.isArray(target) && target.length > 0) {
      return target.map((item) => String(item)).join(', ');
    }
    if (typeof target === 'string' && target.trim().length > 0) {
      return target.trim();
    }
    return null;
  }

  private normalizeCause(cause: unknown): unknown {
    if (cause instanceof Error) {
      const pgError = cause as Error & {
        code?: unknown;
        detail?: unknown;
        constraint?: unknown;
        cause?: unknown;
      };
      return {
        name: cause.name,
        message: cause.message,
        ...(pgError.code !== undefined ? { code: pgError.code } : {}),
        ...(pgError.detail !== undefined ? { detail: pgError.detail } : {}),
        ...(pgError.constraint !== undefined
          ? { constraint: pgError.constraint }
          : {}),
        ...(pgError.cause !== undefined
          ? { cause: this.normalizeCause(pgError.cause) }
          : {}),
      };
    }
    return cause;
  }

  private summarizeCause(cause: unknown): string {
    if (typeof cause === 'string') {
      return cause.replace(/\s+/g, ' ').trim().slice(0, 240);
    }
    if (typeof cause === 'object' && cause !== null) {
      const record = cause as Record<string, unknown>;
      if (typeof record['message'] === 'string') {
        return record['message'].replace(/\s+/g, ' ').trim().slice(0, 240);
      }
    }
    return this.safeSerialize(cause).slice(0, 240);
  }

  private redactSensitive(value: unknown, depth = 0): unknown {
    if (depth > 4 || value === null || typeof value !== 'object') {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.redactSensitive(item, depth + 1));
    }

    const sanitized: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>,
    )) {
      const lowered = key.toLowerCase();
      sanitized[key] = SENSITIVE_META_KEYS.some((s) => lowered.includes(s))
        ? '[REDACTED]'
        : this.redactSensitive(entry, depth + 1);
    }
    return sanitized;
  }

  private safeSerialize(value: unknown): string {
    if (value === null || value === undefined) {
      return 'null';
    }
    if (typeof value === 'string') {
      return value.replace(/\s+/g, ' ').trim();
    }
    try {
      return JSON.stringify(value);
    } catch {
      return '[unserializable]';
    }
  }
}
