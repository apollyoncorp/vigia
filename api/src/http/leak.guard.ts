import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Config } from '../config.js';
import { clientKey } from './client-ip.js';
import { CONFIG } from './tokens.js';

const WINDOW_MS = 60_000;
/** Addresses counted at once. Past it, new ones wait, so memory stays flat. */
const MAX_CLIENTS = 10_000;

/**
 * Only the configured pages may search, and each client only a few times a minute. The Origin
 * check keeps other web pages out; a program can forge it, and is held by the limit.
 */
@Injectable()
export class LeakGuard implements CanActivate {
  private readonly clients = new Map<string, { count: number; resetAt: number }>();

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const origin = request.headers.origin?.toLowerCase();
    if (!origin || !this.config.leaks?.allowedOrigins.includes(origin)) {
      throw new HttpException('origin', 403);
    }
    const key = clientKey(request, this.config.clientIpHeader);
    const wait = this.count(key, this.config.leaks.perMinute);
    if (wait > 0) {
      context.switchToHttp().getResponse<Response>().setHeader('Retry-After', String(wait));
      throw new HttpException('limit', 429);
    }
    return true;
  }

  /** 0 when the request fits, otherwise the seconds to wait. */
  private count(key: string, limit: number): number {
    const now = Date.now();
    let entry = this.clients.get(key);
    if (!entry || entry.resetAt <= now) {
      if (!entry && this.clients.size >= MAX_CLIENTS) {
        for (const [other, { resetAt }] of this.clients) {
          if (resetAt <= now) this.clients.delete(other);
        }
        if (this.clients.size >= MAX_CLIENTS) return WINDOW_MS / 1000;
      }
      entry = { count: 0, resetAt: now + WINDOW_MS };
      this.clients.set(key, entry);
    }
    if (entry.count >= limit) return Math.ceil((entry.resetAt - now) / 1000);
    entry.count += 1;
    return 0;
  }
}
