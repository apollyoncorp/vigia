import { bearingDeg, distanceKm, type Side, sideOf } from './geo/distance.js';
import type { Municipalities } from './geo/municipalities.js';
import { INPE_SOURCE, isoSeconds, type SourceMeta, sourceMeta } from './freshness.js';
import type { InpeCollector } from './inpe/collector.js';
import { type FireQuery, parseFireQuery } from './query.js';
import type { HotspotStore } from './store.js';
import { type Clock, type FeedState, type Hotspot, WINDOW_HOURS, WINDOW_MS } from './types.js';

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

/** There is nothing trustworthy to answer with. Never to be turned into an empty list. */
export class SourceUnavailableError extends Error {
  override name = 'SourceUnavailableError';
  constructor(readonly meta: Meta) {
    super('No recent data from INPE. This does not mean there is no fire.');
  }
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
      throw new SourceUnavailableError(meta);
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

function feedStatus(feed: FeedState) {
  return {
    last_attempt_at: feed.lastAttemptAt === null ? null : isoSeconds(feed.lastAttemptAt),
    last_success_at: feed.lastSuccessAt === null ? null : isoSeconds(feed.lastSuccessAt),
    consecutive_failures: feed.consecutiveFailures,
    files_loaded: feed.filesLoaded,
    files_missing: feed.filesMissing,
  };
}
