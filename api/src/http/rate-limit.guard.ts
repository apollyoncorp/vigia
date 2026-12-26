import { type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  getOptionsToken,
  getStorageToken,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import type { Config } from '../config.js';
import { clientKey, type RequestAddress } from './client-ip.js';
import { CONFIG } from './tokens.js';

@Injectable()
export class RateLimitGuard extends ThrottlerGuard {
  constructor(
    @Inject(getOptionsToken()) options: ThrottlerModuleOptions,
    @Inject(getStorageToken()) storage: ThrottlerStorage,
    reflector: Reflector,
    @Inject(CONFIG) private readonly config: Config,
  ) {
    super(options, storage, reflector);
  }

  protected override getTracker(request: Record<string, unknown>): Promise<string> {
    return Promise.resolve(
      clientKey(request as unknown as RequestAddress, this.config.clientIpHeader),
    );
  }

  /** One budget for each client, not one for each route. */
  protected override generateKey(_context: ExecutionContext, tracker: string): string {
    return tracker;
  }
}
