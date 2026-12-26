import type { Fire, FireService } from './fires.service.js';
import {
  isoSeconds,
  type SourceMeta,
  type SourceStatus,
  SourceUnavailableError,
} from './freshness.js';
import type { Municipalities } from './geo/municipalities.js';
import { MAX_DAYS, type NearbyQuery, parseNearbyQuery } from './query.js';
import type { Earthquake, QuakeService } from './quakes.service.js';
import { type Clock, WINDOW_HOURS } from './types.js';
import type { WarningService, WeatherWarning } from './warnings.service.js';

export const NEARBY_NOTICE =
  'Satellite hot spots, recorded tremors and official weather warnings. This is not an emergency service: call 193 or 199.';

export interface Section<T> {
  status: SourceStatus;
  source_id: string;
  /** null when the source is unavailable: that is not zero. */
  count: number | null;
  items: T[];
}

export interface Nearby {
  data: {
    fires: Section<Fire>;
    earthquakes: Section<Earthquake>;
    warnings: Section<WeatherWarning> & { hail: boolean | null };
  };
  pagination: { limit: number };
  meta: {
    generated_at: string;
    fire_window_hours: number;
    earthquake_window_days: number;
    sources: SourceMeta[];
    notice: string;
  };
}

/** The three kinds around one place. A source that is down takes only its own part with it. */
export class NearbyService {
  constructor(
    private readonly fires: FireService,
    private readonly quakes: QuakeService,
    private readonly warnings: WarningService,
    private readonly places: Municipalities,
    private readonly now: Clock,
  ) {}

  /** @throws InvalidQueryError, SourceUnavailableError when all three are down */
  search(input: unknown): Nearby {
    const query = parseNearbyQuery(input, {
      now: this.now,
      hasMunicipality: (code) => this.places.get(code) !== undefined,
    });
    const fires = this.fireSection(query);
    const quakeSource = this.quakes.source();
    const warningSource = this.warnings.source();
    const meta = {
      generated_at: isoSeconds(this.now()),
      fire_window_hours: WINDOW_HOURS,
      earthquake_window_days: MAX_DAYS,
      sources: [fires.source, quakeSource, warningSource],
      notice: NEARBY_NOTICE,
    };
    if (meta.sources.every((source) => source.status === 'unavailable')) {
      throw new SourceUnavailableError(
        'No recent data from any source. This does not mean there is nothing nearby.',
        meta,
      );
    }
    const near = 'near' in query ? { near: query.near } : {};
    const municipality = 'municipality' in query ? query.municipality : undefined;
    const quakes = this.quakes.match({ days: MAX_DAYS, ...near }, municipality);
    const warnings = this.warnings.match(municipality === undefined ? near : { municipality });
    const warningSection = section(warningSource, warnings, query.limit);
    return {
      data: {
        fires: fires.section,
        earthquakes: section(quakeSource, quakes, query.limit),
        warnings: {
          ...warningSection,
          hail: warningSection.count === null ? null : warnings.some((warning) => warning.hail),
        },
      },
      pagination: { limit: query.limit },
      meta,
    };
  }

  private fireSection(query: NearbyQuery): { source: SourceMeta; section: Section<Fire> } {
    const where: Record<string, string> =
      'near' in query
        ? {
            lat: String(query.near.lat),
            lon: String(query.near.lon),
            radius_km: String(query.near.radiusKm),
          }
        : { municipality: String(query.municipality) };
    try {
      const list = this.fires.search({ ...where, limit: String(query.limit) });
      const source = list.meta.sources[0]!;
      return {
        source,
        section: {
          status: source.status,
          source_id: source.id,
          count: list.pagination.total,
          items: list.data,
        },
      };
    } catch (error) {
      if (!(error instanceof SourceUnavailableError)) throw error;
      const source = this.fires.status().meta.sources[0]!;
      return { source, section: section<Fire>(source, [], query.limit) };
    }
  }
}

function section<T>(source: SourceMeta, matches: T[], limit: number): Section<T> {
  const down = source.status === 'unavailable';
  return {
    status: source.status,
    source_id: source.id,
    count: down ? null : matches.length,
    items: down ? [] : matches.slice(0, limit),
  };
}
