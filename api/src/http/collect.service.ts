import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import type { Config } from '../config.js';
import type { Core } from '../core/index.js';
import { CONFIG, CORE } from './tokens.js';

@Injectable()
export class CollectService implements OnApplicationBootstrap {
  constructor(
    @Inject(CORE) private readonly core: Core,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Not awaited: the server answers 503 until the first collection lands. */
  onApplicationBootstrap(): void {
    void this.core.collector.collect('daily');
    void this.core.collector.collect('tenMinute');
    void this.tremors();
    void this.warnings();
    void this.breachLists();
  }

  @Interval(6 * 60 * 60_000)
  async breachLists(): Promise<void> {
    if (this.config.leaks) await this.core.breachLists.collect();
  }

  @Interval(10 * 60_000)
  tremors(): Promise<void> {
    return this.core.usp.collect();
  }

  @Interval(10 * 60_000)
  warnings(): Promise<void> {
    return this.core.inmet.collect();
  }

  @Interval(5 * 60_000)
  tenMinute(): Promise<void> {
    return this.core.collector.collect('tenMinute');
  }

  @Interval(15 * 60_000)
  daily(): Promise<void> {
    return this.core.collector.collect('daily');
  }
}
