import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../types/authenticated-user.type.js';

@Injectable()
export class RawBodyMiddleware implements NestMiddleware {
  use(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
    if (Buffer.isBuffer(req.rawBody)) {
      next();
      return;
    }

    if (req.readableEnded) {
      if (req.body && typeof req.body === 'object') {
        req.rawBody = Buffer.from(JSON.stringify(req.body), 'utf8');
      }
      next();
      return;
    }

    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(
        typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk,
      );
    });
    req.on('end', () => {
      req.rawBody = Buffer.concat(chunks);
      next();
    });
    req.on('error', (error: Error) => {
      next(error);
    });
  }
}
