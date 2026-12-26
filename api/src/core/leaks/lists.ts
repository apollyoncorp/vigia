import { z } from 'zod';
import { fetchText, type FetchLike } from '../download.js';
import { isoSeconds } from '../freshness.js';
import { type Clock, HOUR_MS } from '../types.js';
import { BreachIndex, type ListedBreach } from './match.js';

/** Reloaded after this. */
export const LIST_REFRESH_MS = 6 * HOUR_MS;
/** Older than this a list no longer says what is sensitive, and nothing is answered. */
export const LIST_MAX_AGE_MS = 7 * 24 * HOUR_MS;
const RETRY_MS = 60_000;
const MAX_BYTES = 10 * 1024 * 1024;

const xonShape = z.object({
  exposedBreaches: z.array(
    z.object({
      breachID: z.string(),
      domain: z.string().nullish(),
      breachedDate: z.string().nullish(),
      sensitive: z.boolean(),
      searchable: z.boolean(),
      exposedData: z.array(z.string()).nullish(),
    }),
  ),
});

const hibpShape = z.array(
  z.object({
    Name: z.string(),
    Title: z.string(),
    Domain: z.string().nullish(),
    BreachDate: z.string().nullish(),
    IsSensitive: z.boolean(),
    DataClasses: z.array(z.string()).nullish(),
  }),
);

const year = (date: string | null | undefined): number | null =>
  /^\d{4}/.test(date ?? '') ? Number((date as string).slice(0, 4)) : null;
const domain = (text: string | null | undefined): string =>
  (text ?? '')
    .trim()
    .toLowerCase()
    .replace(/^www\./, '');
const passwords = (data: string[] | null | undefined): boolean =>
  (data ?? []).some((kind) => /^passwords/i.test(kind));

export function readXon(body: string): ListedBreach[] {
  return xonShape.parse(JSON.parse(body)).exposedBreaches.map((b) => ({
    list: 'xposedornot',
    id: b.breachID,
    names: [b.breachID],
    domain: domain(b.domain),
    year: year(b.breachedDate),
    sensitive: b.sensitive,
    searchable: b.searchable,
    passwords: passwords(b.exposedData),
  }));
}

export function readHibp(body: string): ListedBreach[] {
  return hibpShape.parse(JSON.parse(body)).map((b) => ({
    list: 'hibp',
    id: b.Name,
    names: [b.Name, b.Title],
    domain: domain(b.Domain),
    year: year(b.BreachDate),
    sensitive: b.IsSensitive,
    searchable: true,
    passwords: passwords(b.DataClasses),
  }));
}

const LISTS = [
  {
    id: 'xposedornot',
    name: 'XposedOrNot',
    url: 'https://xposedornot.com/',
    credit: 'Breach list: XposedOrNot.',
    address: 'https://api.xposedornot.com/v1/breaches',
    read: readXon,
  },
  {
    id: 'hibp',
    name: 'Have I Been Pwned',
    url: 'https://haveibeenpwned.com/',
    credit: 'Breach list: Have I Been Pwned (CC BY 4.0).',
    address: 'https://haveibeenpwned.com/api/v3/breaches',
    read: readHibp,
  },
] as const;

export const LIST_URLS = LISTS.map((list) => list.address);

export interface ListMeta {
  id: string;
  name: string;
  url: string;
  credit: string;
  fetched_at: string;
  status: 'ok' | 'stale';
}

/**
 * The two public breach lists, which say what is sensitive. Both are needed: without either one a
 * sensitive breach could be counted or named.
 */
export class BreachLists {
  private readonly loaded = new Map<string, { entries: ListedBreach[]; at: number }>();
  private index: BreachIndex | null = null;
  private loading: Promise<void> | null = null;
  private lastAttempt = -Infinity;

  constructor(
    private readonly options: {
      fetch: FetchLike;
      now: Clock;
      userAgent: string;
      onError?: (message: string) => void;
    },
  ) {}

  /** Loads both lists. Never throws: a list that fails keeps its last copy. */
  collect(): Promise<void> {
    this.loading ??= this.load().finally(() => (this.loading = null));
    return this.loading;
  }

  /** The index over both lists, or null when they cannot be trusted. */
  async current(): Promise<{ index: BreachIndex; meta: ListMeta[] } | null> {
    const { now } = this.options;
    const due = LISTS.some((list) => {
      const copy = this.loaded.get(list.id);
      return !copy || now() - copy.at >= LIST_REFRESH_MS;
    });
    if (due && now() - this.lastAttempt >= RETRY_MS) void this.collect();
    // Only a missing list is worth waiting for.
    if (!this.index && this.loading) await this.loading;

    const meta: ListMeta[] = [];
    for (const { id, name, url, credit } of LISTS) {
      const copy = this.loaded.get(id);
      if (!copy || now() - copy.at > LIST_MAX_AGE_MS) return null;
      const status = now() - copy.at < 2 * LIST_REFRESH_MS ? 'ok' : 'stale';
      meta.push({ id, name, url, credit, fetched_at: isoSeconds(copy.at), status });
    }
    return this.index && { index: this.index, meta };
  }

  private async load(): Promise<void> {
    const { fetch, now, userAgent, onError } = this.options;
    this.lastAttempt = now();
    await Promise.all(
      LISTS.map(async (list) => {
        try {
          const download = await fetchText(fetch, list.address, {
            source: list.name,
            userAgent,
            maxBytes: MAX_BYTES,
          });
          if (download.kind !== 'ok') throw new Error(`${list.name} gave no list`);
          const entries = list.read(download.body);
          // A list that marks nothing as sensitive has changed its meaning.
          if (!entries.some((entry) => entry.sensitive)) throw new Error('nothing sensitive');
          this.loaded.set(list.id, { entries, at: now() });
        } catch (error) {
          onError?.(
            `${list.name} list not loaded: ${error instanceof Error ? error.name : 'error'}`,
          );
        }
      }),
    );
    if (this.loaded.size === LISTS.length) {
      this.index = new BreachIndex([...this.loaded.values()].flatMap((copy) => copy.entries));
    }
  }
}
