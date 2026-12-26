import {
  INMET_SOURCE,
  isoSeconds,
  type SourceMeta,
  sourceMeta,
  SourceUnavailableError,
  WARNING_LIMITS,
} from './freshness.js';
import { insideArea, type Area, nearestEdge } from './geo/area.js';
import { bearingDeg, type Side, sideOf } from './geo/distance.js';
import type { Municipalities } from './geo/municipalities.js';
import { type Level, LEVELS, type Warning } from './inmet/source.js';
import { parseWarningQuery, type WarningQuery } from './query.js';
import type { SnapshotCollector } from './snapshot.js';
import type { Clock } from './types.js';

export const WARNING_NOTICE =
  'Official INMET warnings in force or announced. A warning is a forecast, not a report that it happened. This is not an emergency service: call 193 or 199.';

export interface WeatherWarning {
  id: number;
  event: string;
  severity: string;
  level: Level | null;
  starts_at: string;
  ends_at: string;
  in_force: boolean;
  hail: boolean;
  risks: string[];
  instructions: string[];
  area: Area;
  states: string[];
  municipality_count: number;
  distance_km?: number;
  bearing_deg?: number;
  side?: Side;
}

export interface WarningList {
  data: WeatherWarning[];
  pagination: { total: number; limit: number; offset: number };
  meta: { generated_at: string; sources: SourceMeta[]; notice: string };
}

export class WarningService {
  constructor(
    private readonly collector: SnapshotCollector<Warning>,
    private readonly places: Municipalities,
    private readonly now: Clock,
  ) {}

  /** @throws InvalidQueryError, SourceUnavailableError */
  search(input: unknown): WarningList {
    const query = parseWarningQuery(input, {
      now: this.now,
      hasMunicipality: (code) => this.places.get(code) !== undefined,
    });
    const source = this.source();
    const meta = {
      generated_at: isoSeconds(this.now()),
      sources: [source],
      notice: WARNING_NOTICE,
    };
    if (source.status === 'unavailable') {
      throw new SourceUnavailableError(
        'No recent data from INMET. This does not mean there is no warning.',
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
    return sourceMeta(INMET_SOURCE, at, at, this.collector.incomplete, this.now, WARNING_LIMITS);
  }

  /** Every warning not yet over: nearest first when a point is given, then the most severe. */
  match(query: Omit<WarningQuery, 'limit' | 'offset'>): WeatherWarning[] {
    const now = this.now();
    const matches: WeatherWarning[] = [];
    for (const warning of this.collector.items) {
      // Checked on each request: a source that stops updating must not keep a warning alive.
      if (warning.endsAt <= now) continue;
      if (query.state && !warning.states.includes(query.state)) continue;
      if (query.municipality && !warning.municipalities.has(query.municipality)) continue;
      if (query.hail !== undefined && warning.hail !== query.hail) continue;
      const item = toWeatherWarning(warning, now);
      if (query.near) {
        const { lat, lon, radiusKm } = query.near;
        if (insideArea(warning.area, lat, lon)) item.distance_km = 0;
        else {
          const edge = nearestEdge(warning.area, lat, lon);
          if (edge.km > radiusKm) continue;
          const bearing = bearingDeg(lat, lon, edge.lat, edge.lon);
          item.distance_km = Math.round(edge.km * 10) / 10;
          item.bearing_deg = bearing;
          item.side = sideOf(bearing);
        }
      }
      matches.push(item);
    }
    return matches.sort(
      (a, b) =>
        (a.distance_km ?? 0) - (b.distance_km ?? 0) ||
        rank(b.level) - rank(a.level) ||
        a.starts_at.localeCompare(b.starts_at) ||
        a.id - b.id,
    );
  }
}

/** A severity INMET adds later is shown first, not buried. */
function rank(level: Level | null): number {
  return level === null ? LEVELS.length : LEVELS.indexOf(level);
}

function toWeatherWarning(warning: Warning, now: number): WeatherWarning {
  return {
    id: warning.id,
    event: warning.event,
    severity: warning.severity,
    level: warning.level,
    starts_at: isoSeconds(warning.startsAt),
    ends_at: isoSeconds(warning.endsAt),
    in_force: warning.startsAt <= now,
    hail: warning.hail,
    risks: warning.risks,
    instructions: warning.instructions,
    area: warning.area,
    states: warning.states,
    municipality_count: warning.municipalities.size,
  };
}
