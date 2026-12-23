import { HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { map } from 'rxjs';
import { ApiSuccessEnvelope } from '../models/auth.model';

function isApiSuccessEnvelope(body: unknown): body is ApiSuccessEnvelope<unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return false;
  }

  const record = body as Record<string, unknown>;
  return record['success'] === true && 'data' in record && typeof record['timestamp'] === 'string';
}

export const apiResponseInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req).pipe(
    map((event: HttpEvent<unknown>) => {
      if (event instanceof HttpResponse && isApiSuccessEnvelope(event.body)) {
        return event.clone({ body: event.body.data });
      }
      return event;
    }),
  );
};
