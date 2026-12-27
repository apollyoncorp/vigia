import { bearingDeg, distanceKm, type Side, sideOf } from './geo/distance.js';
import type { Municipalities } from './geo/municipalities.js';
import {
  INPE_SOURCE,
  isoSeconds,
  type SourceMeta,
  sourceMeta,
  SourceUnavailableError,
} from './freshness.js';
import type { InpeCollector } from './inpe/collector.js';
import { type FireQuery, parseFireQuery } from './query.js';
import type { HotspotStore } from './store.js';
import { type Clock, type FeedState, type Hotspot, WINDOW_HOURS, WINDOW_MS } from './types.js';

export { SourceUnavailableError };

export const NOTICE =
  'A hot spot is heat seen by a satellite in Brazil. It does not confirm a fire, and one fire can show up more than once. This is not an emergency service: call 193 or 199.';

export interface Fire {
  latitude: number;
  longitude: number;
  detected_at: string;
  satellite: string;
  state: string;
  municipality: { ibge_code: number; name: string };
  biome: string | null;
  frp: number | null;
  distance_km?: number;
  bearing_deg?: number;
  side?: Side;
}

export interface Meta {
  generated_at: string;
  window_hours: number;
  sources: SourceMeta[];
  notice: string;
}

export interface FireList {
  data: Fire[];
  pagination: { total: number; limit: number; offset: number };
  meta: Meta;
}

export interface FireSummary {
  data: {
    total: number;
    by_state: { state: string; count: number }[];
    by_municipality: { ibge_code: number; name: string; state: string; count: number }[];
    by_biome: { biome: string | null; count: number }[];
    by_satellite: { satellite: string; count: number }[];
  };
  meta: Meta;
}

/**
 * Every hot spot of the window in columns, for drawing a map. The nth value of each column is the
 * same hot spot, and `municipality`, `satellite` and `biome` point into the three dictionaries.
 */
export interface FireMap {
  data: {
    count: number;
    /** What `seconds` counts from. */
    base_time: string;
    municipalities: [ibgeCode: number, name: string, state: string][];
    satellites: string[];
    biomes: string[];
    columns: {
      lat: number[];
      lon: number[];
      seconds: number[];
      satellite: number[];
      municipality: number[];
      biome: (number | null)[];
      frp: (number | null)[];
    };
  };
  meta: Meta;
}

interface Match {
  hotspot: Hotspot;
  km?: number;
}

/** The queries, with no transport in them: the HTTP API uses this, and so can any other front door. */
export class FireService {
  constructor(
    private readonly store: HotspotStore,
    private readonly places: Municipalities,
    private readonly collector: InpeCollector,
    private readonly now: Clock,
  ) {}

  /** @throws InvalidQueryError, SourceUnavailableError */
  search(input: unknown): FireList {
    const query = this.parse(input);
    const meta = this.requireData();
    const matches = this.match(query);
    matches.sort(
      (a, b) =>
        (a.km ?? 0) - (b.km ?? 0) ||
        b.hotspot.detectedAt - a.hotspot.detectedAt ||
        a.hotspot.lat - b.hotspot.lat ||
        a.hotspot.lon - b.hotspot.lon,
    );
    return {
      data: matches
        .slice(query.offset, query.offset + query.limit)
        .map((match) => toFire(match, query)),
      pagination: { total: matches.length, limit: query.limit, offset: query.offset },
      meta,
    };
  }

  /** @throws InvalidQueryError, SourceUnavailableError */
  summary(input: unknown): FireSummary {
    const query = this.parse(input);
    const meta = this.requireData();
    const matches = this.match(query);
    const count = <K>(key: (h: Hotspot) => K): [K, number][] => {
      const totals = new Map<K, number>();
      for (const { hotspot } of matches) {
        const k = key(hotspot);
        totals.set(k, (totals.get(k) ?? 0) + 1);
      }
      return [...totals].sort((a, b) => b[1] - a[1]);
    };
    return {
      data: {
        total: matches.length,
        by_state: count((h) => h.municipality.state).map(([state, n]) => ({ state, count: n })),
        by_municipality: count((h) => h.municipality)
          .slice(query.offset, query.offset + query.limit)
          .map(([m, n]) => ({ ibge_code: m.code, name: m.name, state: m.state, count: n })),
        by_biome: count((h) => h.biome).map(([biome, n]) => ({ biome, count: n })),
        by_satellite: count((h) => h.satellite).map(([satellite, n]) => ({ satellite, count: n })),
      },
      meta,
    };
  }

  /**
   * What `map()` would answer now, as JSON text in pieces (a `FireMap`). `key` changes when the
   * answer does, save for the clock readings in `meta`, and `build` is only worth calling then.
   *
   * @throws SourceUnavailableError
   */
  map(): { key: string; build: () => Iterable<string> } {
    const meta = this.requireData();
    const source = meta.sources[0] as SourceMeta;
    const key = [this.store.revision, source.status, source.fetched_at, source.data_as_of].join();
    return { key, build: () => mapJson(this.window(), this.now(), meta) };
  }

  private window(): Hotspot[] {
    const oldest = this.now() - WINDOW_MS;
    const spots: Hotspot[] = [];
    for (const spot of this.store.values()) if (spot.detectedAt >= oldest) spots.push(spot);
    return spots;
  }

  status(): {
    hotspots: number;
    rejected_lines: number;
    feeds: Record<'ten_minute' | 'daily', ReturnType<typeof feedStatus>>;
    meta: Meta;
  } {
    this.store.prune(this.now() - WINDOW_MS);
    return {
      hotspots: this.store.size,
      rejected_lines: this.collector.rejectedLines,
      feeds: {
        ten_minute: feedStatus(this.collector.feeds.tenMinute),
        daily: feedStatus(this.collector.feeds.daily),
      },
      meta: this.meta(),
    };
  }

  private parse(input: unknown): FireQuery {
    return parseFireQuery(input, {
      now: this.now,
      hasMunicipality: (code) => this.places.get(code) !== undefined,
    });
  }

  private meta(): Meta {
    return {
      generated_at: isoSeconds(this.now()),
      window_hours: WINDOW_HOURS,
      sources: [
        sourceMeta(
          INPE_SOURCE,
          this.collector.fetchedAt,
          this.collector.dataAsOf,
          this.collector.incomplete,
          this.now,
        ),
      ],
      notice: NOTICE,
    };
  }

  private requireData(): Meta {
    const meta = this.meta();
    if (meta.sources.every((source) => source.status === 'unavailable')) {
      throw new SourceUnavailableError(
        'No recent data from INPE. This does not mean there is no fire.',
        meta,
      );
    }
    return meta;
  }

  private match(query: FireQuery): Match[] {
    const oldest = Math.max(query.since ?? 0, this.now() - WINDOW_MS);
    const matches: Match[] = [];
    for (const hotspot of this.store.values()) {
      if (hotspot.detectedAt < oldest) continue;
      if (query.state && hotspot.municipality.state !== query.state) continue;
      if (query.municipality && hotspot.municipality.code !== query.municipality) continue;
      if (query.satellite && hotspot.satellite.toUpperCase() !== query.satellite) continue;
      if (!query.near) {
        matches.push({ hotspot });
        continue;
      }
      const km = distanceKm(query.near.lat, query.near.lon, hotspot.lat, hotspot.lon);
      if (km <= query.near.radiusKm) matches.push({ hotspot, km });
    }
    return matches;
  }
}

/** Values of a column written at a time, so that no large string or array is ever built. */
const BLOCK = 4096;

/**
 * Must be read through in one go: the store can change between two turns of the event loop.
 */
function* mapJson(spots: Hotspot[], now: number, meta: Meta): Iterable<string> {
  // By municipality, then time: neighbours in the columns are alike, which compresses well.
  spots.sort((a, b) => a.municipality.code - b.municipality.code || a.detectedAt - b.detectedAt);
  let base = now;
  const municipalities = new Map<number, number>();
  const satellites = new Map<string, number>();
  const biomes = new Map<string, number>();
  const names: FireMap['data']['municipalities'] = [];
  const add = <K>(map: Map<K, number>, key: K) => {
    if (!map.has(key)) map.set(key, map.size);
  };
  for (const spot of spots) {
    base = Math.min(base, spot.detectedAt);
    const { code, name, state } = spot.municipality;
    if (!municipalities.has(code)) names.push([code, name, state]);
    add(municipalities, code);
    add(satellites, spot.satellite);
    if (spot.biome !== null) add(biomes, spot.biome);
  }
  const head = JSON.stringify({
    count: spots.length,
    base_time: isoSeconds(base),
    municipalities: names,
    satellites: [...satellites.keys()],
    biomes: [...biomes.keys()],
  });
  yield `{"data":${head.slice(0, -1)},"columns":{`;

  const columns: [keyof FireMap['data']['columns'], (spot: Hotspot) => number | string][] = [
    ['lat', (spot) => spot.lat],
    ['lon', (spot) => spot.lon],
    ['seconds', (spot) => Math.round((spot.detectedAt - base) / 1000)],
    ['satellite', (spot) => satellites.get(spot.satellite) as number],
    ['municipality', (spot) => municipalities.get(spot.municipality.code) as number],
    ['biome', (spot) => (spot.biome === null ? 'null' : (biomes.get(spot.biome) as number))],
    ['frp', (spot) => spot.frp ?? 'null'],
  ];
  for (const [at, [column, value]] of columns.entries()) {
    yield `${at === 0 ? '' : ','}"${column}":[`;
    for (let i = 0; i < spots.length; i += BLOCK) {
      const block = spots
        .slice(i, i + BLOCK)
        .map(value)
        .join(',');
      yield i === 0 ? block : `,${block}`;
    }
    yield ']';
  }
  yield `}},"meta":${JSON.stringify(meta)}}`;
}

function toFire({ hotspot, km }: Match, query: FireQuery): Fire {
  const fire: Fire = {
    latitude: hotspot.lat,
    longitude: hotspot.lon,
    detected_at: isoSeconds(hotspot.detectedAt),
    satellite: hotspot.satellite,
    state: hotspot.municipality.state,
    municipality: { ibge_code: hotspot.municipality.code, name: hotspot.municipality.name },
    biome: hotspot.biome,
    frp: hotspot.frp,
  };
  if (query.near && km !== undefined) {
    const bearing = bearingDeg(query.near.lat, query.near.lon, hotspot.lat, hotspot.lon);
    fire.distance_km = Math.round(km * 10) / 10;
    fire.bearing_deg = bearing;
    fire.side = sideOf(bearing);
  }
  return fire;
}

export function feedStatus(feed: FeedState) {
  return {
    last_attempt_at: feed.lastAttemptAt === null ? null : isoSeconds(feed.lastAttemptAt),
    last_success_at: feed.lastSuccessAt === null ? null : isoSeconds(feed.lastSuccessAt),
    consecutive_failures: feed.consecutiveFailures,
    files_loaded: feed.filesLoaded,
    files_missing: feed.filesMissing,
  };
}
