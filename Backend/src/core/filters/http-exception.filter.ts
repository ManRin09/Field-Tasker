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
import { REQUEST_ID_HEADER } from '../middlewares/request-logger.middleware.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

export interface ApiErrorResponse {
  readonly success: false;
  readonly statusCode: number;
  readonly message: string | string[];
  readonly path: string;
  readonly timestamp: string;
  readonly requestId: string | null;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<AuthenticatedRequest>();
    const response = ctx.getResponse<Response>();

    const requestId =
      request.requestId ?? request.header(REQUEST_ID_HEADER) ?? null;
    const path = request.originalUrl || request.url;
    const { statusCode, message } = this.resolveException(exception);

    if (statusCode >= HttpStatus.INTERNAL_SERVER_ERROR) {
      const isProduction = process.env['NODE_ENV'] === 'production';
      const stack =
        !isProduction && exception instanceof Error
          ? exception.stack
          : undefined;
      this.logger.error(
        `[${requestId ?? 'no-id'}] ${request.method} ${path} -> ${statusCode}`,
        stack,
      );
    }

    const body: ApiErrorResponse = {
      success: false,
      statusCode,
      message,
      path,
      timestamp: new Date().toISOString(),
      requestId,
    };

    response.status(statusCode).json(body);
  }

  private resolveException(exception: unknown): {
    statusCode: number;
    message: string | string[];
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
        if (typeof rawMessage === 'string' || Array.isArray(rawMessage)) {
          return {
            statusCode,
            message: Array.isArray(rawMessage)
              ? rawMessage.map((item) => String(item))
              : rawMessage,
          };
        }
      }

      return { statusCode, message: exception.message };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          statusCode: HttpStatus.CONFLICT,
          message: 'Ya existe un registro con los datos únicos proporcionados.',
        };
      }
      if (exception.code === 'P2025') {
        return {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'El recurso solicitado no fue encontrado.',
        };
      }
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'No se pudo procesar la operación en la base de datos.',
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Error interno del servidor.',
    };
  }
}
