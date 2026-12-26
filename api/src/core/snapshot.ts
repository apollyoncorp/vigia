import { type Clock, type FeedState } from './types.js';

export interface Snapshot<T> {
  items: T[];
  /** Entries thrown away because they could not be read. */
  rejected: number;
}

/**
 * A source that is read whole each time: the last good reading is kept in memory and
 * replaced by the next one.
 */
export class SnapshotCollector<T> {
  items: readonly T[] = [];
  rejected = 0;
  readonly feed: FeedState = {
    lastAttemptAt: null,
    lastSuccessAt: null,
    consecutiveFailures: 0,
    filesLoaded: 0,
    filesMissing: 0,
  };

  private running: Promise<void> | null = null;

  constructor(
    private readonly name: string,
    private readonly read: () => Promise<Snapshot<T>>,
    private readonly now: Clock,
    private readonly onError?: (message: string) => void,
  ) {}

  get fetchedAt(): number | null {
    return this.feed.lastSuccessAt;
  }

  /** True when what is in memory may have holes. */
  get incomplete(): boolean {
    return (
      this.feed.lastSuccessAt === null || this.feed.consecutiveFailures > 0 || this.rejected > 0
    );
  }

  collect(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<void> {
    this.feed.lastAttemptAt = this.now();
    try {
      const { items, rejected } = await this.read();
      this.items = items;
      this.rejected = rejected;
      this.feed.lastSuccessAt = this.now();
      this.feed.consecutiveFailures = 0;
      this.feed.filesLoaded = 1;
    } catch (error) {
      this.feed.consecutiveFailures++;
      const reason = error instanceof Error ? error.message : String(error);
      this.onError?.(`${this.name} collection failed: ${reason}`);
    }
  }
}
