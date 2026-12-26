import { createHash } from 'node:crypto';
import { z } from 'zod';
import { fetchText, type FetchLike, HttpStatusError } from '../download.js';
import { isoSeconds } from '../freshness.js';
import type { Clock } from '../types.js';
import type { BreachLists, ListMeta } from './lists.js';
import type { BreachIndex, ListedBreach } from './match.js';

export const LEAKCHECK_URL = 'https://leakcheck.io/api/public?check=';
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 512 * 1024;
const COOLDOWN_MS = 10_000;

export const SENSITIVE_NOTICE =
  'Breaches of sensitive sites are never listed or counted here, whether or not this e-mail is in one.';

export interface LeakTiming {
  /** Between two calls to LeakCheck, which allows one a second. */
  intervalMs: number;
  /** A call that would wait longer than this is refused instead. */
  maxWaitMs: number;
}
const TIMING: LeakTiming = { intervalMs: 1_100, maxWaitMs: 5_500 };

/** The categories LeakCheck uses that say nothing about which sites they came from. */
const DATA_TYPES: Record<string, string> = {
  password: 'password',
  username: 'username',
  profile_name: 'username',
  email: 'email',
  name: 'name',
  first_name: 'name',
  middle_name: 'name',
  last_name: 'name',
  phone: 'phone',
  address: 'address',
  city: 'location',
  state: 'location',
  region: 'location',
  country: 'location',
  zip: 'postal_code',
  dob: 'birth_date',
  gender: 'gender',
  ip: 'ip_address',
  ip1: 'ip_address',
  ip2: 'ip_address',
  company_name: 'employer',
  ssn: 'national_id',
};

export interface Leak {
  name: string;
  /** Month of the breach as YYYY-MM. */
  date: string | null;
  /** What the public list says about this breach: null when it says nothing for that date. */
  password_listed: boolean | null;
  ids: { xposedornot: string | null; hibp: string | null };
}

export interface LeakAnswer {
  found: boolean;
  leaks: Leak[];
  unnamed: { count: number; dates: string[] };
  /** Of all the breaches together, never of one site. */
  data_types: string[];
  notice: string;
  sources: {
    id: string;
    name: string;
    url: string;
    credit: string;
    status: string;
    fetched_at: string;
  }[];
}

export class LeakError extends Error {
  override name = 'LeakError';
  constructor(
    readonly code: 'busy' | 'source_limited' | 'source_unavailable',
    message: string,
    readonly retryAfterSeconds: number,
  ) {
    super(message);
  }
}

const busy = () => new LeakError('busy', 'Too many searches at once. Try again in a moment.', 5);
const limited = () =>
  new LeakError('source_limited', 'LeakCheck is limiting searches. Try again in a moment.', 10);
const down = () =>
  new LeakError(
    'source_unavailable',
    'The search could not be done. This does not mean that nothing was found.',
    60,
  );

const answerShape = z.union([
  z.object({
    success: z.literal(true),
    found: z.number(),
    fields: z.array(z.string()),
    sources: z.array(z.object({ name: z.string(), date: z.string() })),
  }),
  z.object({ success: z.literal(false), error: z.literal('Not found') }),
]);

interface RawAnswer {
  fields: string[];
  sources: { name: string; date: string }[];
}

/** LeakCheck takes this in place of the address, so the address itself goes nowhere. */
export function emailHash(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 24);
}

/** Nothing here logs, caches or keeps what was asked. */
export class LeakService {
  private nextCall = 0;
  private blockedUntil = 0;

  constructor(
    private readonly lists: BreachLists,
    private readonly options: { fetch: FetchLike; now: Clock; userAgent: string },
    private readonly timing: LeakTiming = TIMING,
  ) {}

  /** `hash` is the SHA-256 of the address, 24 hex characters or all 64. */
  async search(hash: string): Promise<LeakAnswer> {
    const lists = await this.lists.current();
    if (!lists) throw down();
    const raw = await this.ask(hash);
    return classify(raw, lists, isoSeconds(this.options.now()));
  }

  private async ask(hash: string): Promise<RawAnswer> {
    await this.turn();
    let body: string;
    try {
      const download = await fetchText(this.options.fetch, `${LEAKCHECK_URL}${hash}`, {
        source: 'LeakCheck',
        userAgent: this.options.userAgent,
        maxBytes: MAX_BYTES,
        timeoutMs: TIMEOUT_MS,
      });
      if (download.kind !== 'ok') throw down();
      body = download.body;
    } catch (error) {
      if (error instanceof HttpStatusError && error.status === 429) {
        this.blockedUntil = this.options.now() + COOLDOWN_MS;
        throw limited();
      }
      // Whatever it was is dropped: it could carry the address that was called.
      throw down();
    }
    let answer: z.infer<typeof answerShape>;
    try {
      answer = answerShape.parse(JSON.parse(body));
    } catch {
      throw down();
    }
    if (!answer.success) return { fields: [], sources: [] };
    // Matches with no source cannot be checked, and "nothing found" would be false.
    if (answer.sources.length === 0 && answer.found > 0) throw down();
    return answer;
  }

  /** One call each interval. The line is short: past the longest wait, the caller is told. */
  private async turn(): Promise<void> {
    const { now } = this.options;
    if (now() < this.blockedUntil) throw limited();
    const at = Math.max(now(), this.nextCall);
    const wait = at - now();
    if (wait > this.timing.maxWaitMs) throw busy();
    this.nextCall = at + this.timing.intervalMs;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if (now() < this.blockedUntil) throw limited();
  }
}

function classify(
  raw: RawAnswer,
  lists: { index: BreachIndex; meta: ListMeta[] },
  fetchedAt: string,
): LeakAnswer {
  const leaks: Leak[] = [];
  const dates: string[] = [];
  let unnamed = 0;
  const seen = new Set<string>();
  for (const source of raw.sources) {
    const date = /^\d{4}-\d{2}$/.test(source.date) ? source.date : null;
    const key = `${source.name}\n${date}`;
    if (seen.has(key) || lists.index.isSensitive(source.name)) continue;
    seen.add(key);
    const entries = lists.index.find(source.name);
    if (entries.length === 0) {
      unnamed += 1;
      if (date) dates.push(date);
      continue;
    }
    const same = sameIncident(entries, date);
    leaks.push({
      name: source.name,
      date,
      password_listed: same.length ? same.some((entry) => entry.passwords) : null,
      ids: {
        xposedornot: same.find((entry) => entry.list === 'xposedornot')?.id ?? null,
        hibp: same.find((entry) => entry.list === 'hibp')?.id ?? null,
      },
    });
  }
  const found = leaks.length + unnamed > 0;
  // With nothing left to show, the categories would hint at what was left out.
  const types = found ? raw.fields.flatMap((field) => DATA_TYPES[field] ?? []) : [];
  return {
    found,
    leaks: leaks.sort(
      (a, b) => (b.date ?? '').localeCompare(a.date ?? '') || a.name.localeCompare(b.name),
    ),
    unnamed: { count: unnamed, dates: dates.sort().reverse() },
    data_types: [...new Set(types)].sort(),
    notice: SENSITIVE_NOTICE,
    sources: [
      {
        id: 'leakcheck',
        name: 'LeakCheck',
        url: 'https://leakcheck.io/',
        credit: 'Powered by LeakCheck',
        status: 'ok',
        fetched_at: fetchedAt,
      },
      ...lists.meta,
    ],
  };
}

/**
 * A site can be breached more than once: only the incident of that time speaks for it, the closest
 * year and no further than a year away.
 */
function sameIncident(entries: ListedBreach[], date: string | null): ListedBreach[] {
  if (!date) return entries.length === 1 ? entries : [];
  const year = Number(date.slice(0, 4));
  const gap = (entry: ListedBreach) => (entry.year === null ? 0 : Math.abs(entry.year - year));
  const closest = Math.min(...entries.map(gap));
  return closest > 1 ? [] : entries.filter((entry) => gap(entry) === closest);
}
