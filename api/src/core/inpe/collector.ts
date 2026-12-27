import type { Municipalities } from '../geo/municipalities.js';
import type { HotspotStore } from '../store.js';
import { type Clock, type FeedName, type FeedState, HOUR_MS, WINDOW_MS } from '../types.js';
import { download, type FetchLike, type Validators } from './http.js';
import { parseDaily, parseTenMinute, type Parsed } from './parser.js';

const LISTING_MAX_BYTES = 2 * 1024 * 1024;
const TEN_MINUTE_MAX_BYTES = 4 * 1024 * 1024;
/** A dry season day is about 8 MB. */
const DAILY_MAX_BYTES = 64 * 1024 * 1024;
/** Observed: a file stamped 19:50 holds the detections of 19:30. */
export const PUBLISH_LAG_MS = 20 * 60_000;
const GIVE_UP_AFTER = 5;
/**
 * INPE creates the file of the new day a few minutes after midnight UTC: between 00:05 and 00:10
 * on 2026-12-27, measured. Until this long into the day, its absence is not a failure.
 */
const NEW_DAY_GRACE_MS = HOUR_MS;

const FILE_NAME = /focos_10min_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})\.csv/g;

export interface CollectorOptions {
  fetch: FetchLike;
  now: Clock;
  userAgent: string;
  onError?: (message: string) => void;
}

export class InpeCollector {
  readonly feeds: Record<FeedName, FeedState> = { tenMinute: newFeed(), daily: newFeed() };
  rejectedLines = 0;
  /** Time of the newest data any file has shown. */
  dataAsOf: number | null = null;

  private readonly loaded = new Map<string, number>();
  private readonly daily = new Map<string, Validators>();
  /** Files now in the window that had lines we could not read, and how many. */
  private readonly unread = new Map<string, number>();
  private queue: Promise<void> = Promise.resolve();
  private readonly pending = new Set<FeedName>();

  constructor(
    private readonly store: HotspotStore,
    private readonly places: Municipalities,
    private readonly options: CollectorOptions,
  ) {}

  /** Time of the last collection that worked, from either feed. */
  get fetchedAt(): number | null {
    const times = [this.feeds.tenMinute.lastSuccessAt, this.feeds.daily.lastSuccessAt];
    const known = times.filter((t) => t !== null);
    return known.length > 0 ? Math.max(...known) : null;
  }

  /**
   * True when what is in memory may have holes: a feed that has not finished its first
   * collection, one that failed last time, or a file or line of the window that could not be read.
   */
  get incomplete(): boolean {
    if (this.unread.size > 0) return true;
    return Object.values(this.feeds).some(
      (feed) =>
        feed.lastSuccessAt === null || feed.consecutiveFailures > 0 || feed.filesMissing > 0,
    );
  }

  /** One collection at a time. A feed already waiting for its turn is not queued twice. */
  collect(feed: FeedName): Promise<void> {
    if (this.pending.has(feed)) return this.queue;
    this.pending.add(feed);
    this.queue = this.queue.then(async () => {
      this.pending.delete(feed);
      await this.run(feed);
    });
    return this.queue;
  }

  private async run(feed: FeedName): Promise<void> {
    const state = this.feeds[feed];
    state.lastAttemptAt = this.options.now();
    try {
      if (feed === 'daily') await this.collectDaily(state);
      else await this.collectTenMinute(state);
      state.lastSuccessAt = this.options.now();
      state.consecutiveFailures = 0;
    } catch (error) {
      state.consecutiveFailures++;
      this.report(`${feed} collection failed: ${describe(error)}`);
    }
    this.store.prune(this.options.now() - WINDOW_MS);
  }

  private async collectTenMinute(state: FeedState): Promise<void> {
    const listing = await this.download('10min/', LISTING_MAX_BYTES);
    if (listing.kind !== 'ok') throw new Error('the listing is not there');
    const oldest = this.options.now() - WINDOW_MS;
    const files = new Map<string, number>();
    for (const [name, y, mo, d, h, mi] of listing.body.matchAll(FILE_NAME)) {
      files.set(name, Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!));
    }
    if (files.size === 0) throw new Error('the listing names no file');
    for (const [name, stamp] of this.loaded) {
      if (stamp >= oldest) continue;
      this.loaded.delete(name);
      this.unread.delete(name);
    }

    const wanted = [...files]
      .filter(([name, stamp]) => stamp >= oldest && !this.loaded.has(name))
      .sort((a, b) => b[1] - a[1]);
    let failed = 0;
    let inARow = 0;
    let done = 0;
    for (const [name, stamp] of wanted) {
      try {
        const file = await this.download(`10min/${name}`, TEN_MINUTE_MAX_BYTES);
        if (file.kind !== 'ok') throw new Error(`${name} is not there`);
        const now = this.options.now();
        this.take(name, parseTenMinute(file.body, this.places, now), oldest);
        // An empty file still says that there was nothing to see at that time.
        this.seen(Math.min(stamp - PUBLISH_LAG_MS, now));
        this.loaded.set(name, stamp);
        inARow = 0;
        done++;
      } catch (error) {
        failed++;
        this.report(describe(error));
        if (++inARow >= GIVE_UP_AFTER) break;
      }
    }
    state.filesLoaded = this.loaded.size;
    state.filesMissing = wanted.length - done;
    if (failed > 0 && done === 0) throw new Error(`no file could be read, ${failed} failed`);
  }

  private async collectDaily(state: FeedState): Promise<void> {
    const now = this.options.now();
    // Today and the two days before it are what it takes to cover 48 hours.
    const days = [0, 1, 2].map((back) =>
      new Date(now - back * 24 * HOUR_MS).toISOString().slice(0, 10).replaceAll('-', ''),
    );
    for (const day of this.daily.keys()) {
      if (days.includes(day)) continue;
      this.daily.delete(day);
      this.unread.delete(day);
    }
    let worked = 0;
    let failed = 0;
    for (const [back, day] of days.entries()) {
      try {
        const path = `diario/Brasil/focos_diario_br_${day}.csv`;
        const file = await this.download(path, DAILY_MAX_BYTES, this.daily.get(day));
        if (file.kind === 'not-found') {
          if (back > 0 || now % (24 * HOUR_MS) >= NEW_DAY_GRACE_MS) failed++;
          continue;
        }
        if (file.kind === 'ok') {
          const parsed = parseDaily(file.body, this.places, this.options.now());
          this.take(day, parsed, now - WINDOW_MS);
          if (parsed.newest !== null) this.seen(parsed.newest);
          this.daily.set(day, file.validators);
        }
        worked++;
      } catch (error) {
        failed++;
        this.report(describe(error));
      }
    }
    state.filesLoaded = this.daily.size;
    state.filesMissing = failed;
    if (worked === 0) throw new Error('no daily file could be read');
  }

  private take(file: string, parsed: Parsed, oldest: number): void {
    this.rejectedLines += parsed.rejected;
    if (parsed.rejected > 0) this.unread.set(file, parsed.rejected);
    else this.unread.delete(file);
    for (const hotspot of parsed.hotspots) {
      if (hotspot.detectedAt >= oldest) this.store.add(hotspot);
    }
  }

  private seen(time: number): void {
    this.dataAsOf = Math.max(this.dataAsOf ?? 0, time);
  }

  private download(path: string, maxBytes: number, validators?: Validators) {
    return download(this.options.fetch, path, {
      userAgent: this.options.userAgent,
      maxBytes,
      ...(validators && { validators }),
    });
  }

  private report(message: string): void {
    this.options.onError?.(message);
  }
}

function newFeed(): FeedState {
  return {
    lastAttemptAt: null,
    lastSuccessAt: null,
    consecutiveFailures: 0,
    filesLoaded: 0,
    filesMissing: 0,
  };
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
