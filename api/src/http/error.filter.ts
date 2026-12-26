import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { SourceUnavailableError } from '../core/freshness.js';
import { LeakError } from '../core/leaks/service.js';
import { InvalidQueryError } from '../core/query.js';

const CODES: Record<number, string> = {
  403: 'origin_not_allowed',
  404: 'not_found',
  413: 'too_large',
  429: 'too_many_requests',
};

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof InvalidQueryError) {
      response.status(400).json({
        error: { code: 'invalid_query', message: error.message, fields: error.fields },
      });
    } else if (error instanceof SourceUnavailableError) {
      response
        .status(503)
        .set('Retry-After', '60')
        .json({
          error: { code: 'source_unavailable', message: error.message },
          meta: error.meta as object,
        });
    } else if (error instanceof LeakError) {
      response
        .status(503)
        .set('Retry-After', String(error.retryAfterSeconds))
        .json({ error: { code: error.code, message: error.message } });
    } else if (error instanceof HttpException) {
      const status = error.getStatus();
      response.status(status).json({
        error: {
          code: CODES[status] ?? 'request_refused',
          message:
            status === 429
              ? 'Too many requests. Wait and try again.'
              : status === 403
                ? 'This page is not allowed to search.'
                : 'Nothing answers here.',
        },
      });
    } else {
      // Only the kind of error and where it happened: a message could repeat what was asked.
      const trace = error instanceof Error ? error.stack?.split('\n').slice(1).join('\n') : '';
      this.logger.error(`${error instanceof Error ? error.name : typeof error}\n${trace ?? ''}`);
      response
        .status(500)
        .json({ error: { code: 'internal_error', message: 'Something went wrong.' } });
    }
  }
}
