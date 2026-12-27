import type { ThrottlerStorage } from '@nestjs/throttler';

interface Entry {
  count: number;
  resetAt: number;
}

/**
 * Counts requests by client in fixed windows, for at most `maxClients` clients. Past that the
 * oldest count is dropped: memory stays flat and a new client is still served. Whoever holds that
 * many addresses is not stopped by a limit by address anyway.
 */
export class ClientCounter implements ThrottlerStorage {
  /** In the order the windows end. */
  private readonly clients = new Map<string, Entry>();

  constructor(
    private readonly windowMs: number,
    private readonly maxClients = 50_000,
  ) {}

  get size(): number {
    return this.clients.size;
  }

  /** `wait` is 0 when the request fits, otherwise the seconds until the window ends. */
  take(key: string, limit: number): { count: number; resetIn: number; wait: number } {
    const now = Date.now();
    for (const [other, { resetAt }] of this.clients) {
      if (resetAt > now) break;
      this.clients.delete(other);
    }
    let entry = this.clients.get(key);
    if (!entry) {
      if (this.clients.size >= this.maxClients) {
        this.clients.delete(this.clients.keys().next().value as string);
      }
      entry = { count: 0, resetAt: now + this.windowMs };
      this.clients.set(key, entry);
    }
    const resetIn = Math.ceil((entry.resetAt - now) / 1000);
    if (entry.count >= limit) return { count: limit + 1, resetIn, wait: resetIn };
    entry.count += 1;
    return { count: entry.count, resetIn, wait: 0 };
  }

  /** What @nestjs/throttler asks of a storage. */
  increment(key: string, _ttl: number, limit: number) {
    const { count, resetIn, wait } = this.take(key, limit);
    return Promise.resolve({
      totalHits: count,
      timeToExpire: resetIn,
      isBlocked: wait > 0,
      timeToBlockExpire: wait,
    });
  }
}
