import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import { requestContextStorage } from '../context/request-context.js';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

export const REQUEST_ID_HEADER = 'x-request-id';

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const incomingId = req.header(REQUEST_ID_HEADER)?.trim();
    const requestId =
      incomingId && incomingId.length > 0 ? incomingId : randomUUID();

    req.requestId = requestId;
    res.setHeader(REQUEST_ID_HEADER, requestId);

    const startedAt = Date.now();
    const sanitizedUrl = this.sanitizeUrl(req.originalUrl || req.url);

    res.on('finish', () => {
      const durationMs = Date.now() - startedAt;
      this.logger.log(
        `[${requestId}] ${req.method} ${sanitizedUrl} ${res.statusCode} - ${durationMs}ms`,
      );
    });

    requestContextStorage.run({ requestId }, () => {
      next();
    });
  }

  private sanitizeUrl(url: string): string {
    const queryIndex = url.indexOf('?');
    if (queryIndex === -1) {
      return url;
    }

    const path = url.slice(0, queryIndex);
    const params = new URLSearchParams(url.slice(queryIndex + 1));
    const sensitiveKeys = [
      'token',
      'access_token',
      'refresh_token',
      'password',
      'secret',
      'key',
    ];

    for (const key of Array.from(params.keys())) {
      if (
        sensitiveKeys.some((sensitive) => key.toLowerCase().includes(sensitive))
      ) {
        params.set(key, '[REDACTED]');
      }
    }

    const serialized = params.toString();
    return serialized ? `${path}?${serialized}` : path;
  }
}
