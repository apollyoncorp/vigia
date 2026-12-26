import {
  isoSeconds,
  sourceMeta,
  SourceUnavailableError,
  TREMOR_LIMITS,
  USP_SOURCE,
} from './freshness.js';
import type { SourceMeta } from './freshness.js';
import { bearingDeg, distanceKm, type Side, sideOf } from './geo/distance.js';
import { parseQuakeQuery, type QuakeQuery } from './query.js';
import type { SnapshotCollector } from './snapshot.js';
import { type Clock, HOUR_MS } from './types.js';
import { type Quake, WINDOW_DAYS } from './usp/source.js';

export const TREMOR_NOTICE =
  'Tremors recorded by the Brazilian seismic network, small ones included. This is not an emergency service: call 193 or 199.';

export interface Earthquake {
  id: string;
  occurred_at: string;
  latitude: number;
  longitude: number;
  magnitude: number | null;
  magnitude_type: string | null;
  depth_km: number | null;
  place: string;
  state: string | null;
  distance_km?: number;
  bearing_deg?: number;
  side?: Side;
}

export interface EarthquakeList {
  data: Earthquake[];
  pagination: { total: number; limit: number; offset: number };
  meta: { generated_at: string; window_days: number; sources: SourceMeta[]; notice: string };
}

export class QuakeService {
  constructor(
    private readonly collector: SnapshotCollector<Quake>,
    private readonly now: Clock,
  ) {}

  /** @throws InvalidQueryError, SourceUnavailableError */
  search(input: unknown): EarthquakeList {
    const query = parseQuakeQuery(input);
    const source = this.source();
    const meta = {
      generated_at: isoSeconds(this.now()),
      window_days: WINDOW_DAYS,
      sources: [source],
      notice: TREMOR_NOTICE,
    };
    if (source.status === 'unavailable') {
      throw new SourceUnavailableError(
        'No recent data from USP. This does not mean there was no tremor.',
        meta,
      );
    }
    const matches = this.match(query);
    return {
      data: matches.slice(query.offset, query.offset + query.limit),
      pagination: { total: matches.length, limit: query.limit, offset: query.offset },
      meta,
    };
  }

  source(): SourceMeta {
    const at = this.collector.fetchedAt;
    // The list is as of the last reading: an old newest tremor only means a calm spell.
    return sourceMeta(USP_SOURCE, at, at, this.collector.incomplete, this.now, TREMOR_LIMITS);
  }

  /** Every match, nearest first when a point is given, otherwise newest first. */
  match(query: Omit<QuakeQuery, 'limit' | 'offset'>, municipality?: number): Earthquake[] {
    const oldest = this.now() - query.days * 24 * HOUR_MS;
    const matches: { quake: Quake; km: number }[] = [];
    for (const quake of this.collector.items) {
      if (quake.occurredAt < oldest) continue;
      if (query.state && quake.state !== query.state) continue;
      if (municipality !== undefined && quake.municipality !== municipality) continue;
      if (
        query.minMagnitude !== undefined &&
        !((quake.magnitude ?? -Infinity) >= query.minMagnitude)
      )
        continue;
      const km = query.near ? distanceKm(query.near.lat, query.near.lon, quake.lat, quake.lon) : 0;
      if (query.near && km > query.near.radiusKm) continue;
      matches.push({ quake, km });
    }
    matches.sort((a, b) => a.km - b.km || b.quake.occurredAt - a.quake.occurredAt);
    return matches.map(({ quake, km }) => {
      const item: Earthquake = {
        id: quake.id,
        occurred_at: isoSeconds(quake.occurredAt),
        latitude: quake.lat,
        longitude: quake.lon,
        magnitude: quake.magnitude,
        magnitude_type: quake.magnitudeType,
        depth_km: quake.depthKm,
        place: quake.place,
        state: quake.state,
      };
      if (query.near) {
        const bearing = bearingDeg(query.near.lat, query.near.lon, quake.lat, quake.lon);
        item.distance_km = Math.round(km * 10) / 10;
        item.bearing_deg = bearing;
        item.side = sideOf(bearing);
      }
      return item;
    });
  }
}
