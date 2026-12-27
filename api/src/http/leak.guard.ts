import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Config } from '../config.js';
import { ClientCounter } from './client-counter.js';
import { clientKey } from './client-ip.js';
import { CONFIG } from './tokens.js';

/**
 * Only the configured pages may search, and each client only a few times a minute. The Origin
 * check keeps other web pages out; a program can forge it, and is held by the limit.
 */
@Injectable()
export class LeakGuard implements CanActivate {
  private readonly clients = new ClientCounter(60_000);

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.headers.origin?.toLowerCase();
    if (!origin || !this.config.leaks?.allowedOrigins.includes(origin)) {
      throw new HttpException('origin', 403);
    }
    const key = clientKey(request, this.config.clientIpHeader);
    const { wait } = this.clients.take(key, this.config.leaks.perMinute);
    if (wait > 0) {
      context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(wait));
      throw new HttpException('limit', 429);
    }
    return true;
  }
}
