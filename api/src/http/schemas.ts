// Response shapes for the OpenAPI document. The tests check real answers against them.
import type { ApiResponseSchemaHost } from '@nestjs/swagger';
import { z } from 'zod';
import { SIDES } from '../core/geo/distance.js';

const source = z.strictObject({
  id: z.string(),
  name: z.string(),
  url: z.string(),
  credit: z.string(),
  fetched_at: z.string().nullable(),
  data_as_of: z.string().nullable(),
  age_seconds: z.number().int().nullable(),
  status: z
    .enum(['ok', 'partial', 'stale', 'unavailable'])
    .describe(
      'partial: something could not be collected, so items may be missing. stale: the data is old (INPE more than 90 minutes, USP more than 60, INMET more than 30). When both apply, the status is stale and warning is present.',
    ),
  warning: z.string().optional().describe('Present when items may be missing'),
});

const meta = z.strictObject({
  generated_at: z.string(),
  window_hours: z.number().int(),
  sources: z.array(source),
  notice: z.string(),
});

const fire = z.strictObject({
  latitude: z.number(),
  longitude: z.number(),
  detected_at: z.string(),
  satellite: z.string(),
  state: z.string(),
  municipality: z.strictObject({ ibge_code: z.number().int(), name: z.string() }),
  biome: z.string().nullable(),
  frp: z.number().nullable().describe('Fire radiative power in MW, when INPE gives it'),
  distance_km: z.number().optional().describe('Only when lat and lon are sent'),
  bearing_deg: z.number().int().optional().describe('From your point, clockwise from north'),
  side: z.enum(SIDES).optional(),
});

const count = z.number().int();
const feed = z.strictObject({
  last_attempt_at: z.string().nullable(),
  last_success_at: z.string().nullable(),
  consecutive_failures: count,
  files_loaded: count,
  files_missing: count,
});

export const fireList = z.strictObject({
  data: z.array(fire),
  pagination: z.strictObject({ total: count, limit: count, offset: count }),
  meta,
});

export const fireSummary = z.strictObject({
  data: z.strictObject({
    total: count,
    by_state: z.array(z.strictObject({ state: z.string(), count })),
    by_municipality: z.array(
      z.strictObject({ ibge_code: count, name: z.string(), state: z.string(), count }),
    ),
    by_biome: z.array(z.strictObject({ biome: z.string().nullable(), count })),
    by_satellite: z.array(z.strictObject({ satellite: z.string(), count })),
  }),
  meta,
});

const column = z.array(z.number());
const indexColumn = z.array(z.number().int());

export const fireMap = z.strictObject({
  data: z.strictObject({
    count,
    base_time: z.string().describe('What seconds counts from'),
    municipalities: z
      .array(z.array(z.union([z.number().int(), z.string()])))
      .describe('[IBGE code, name, state] of each'),
    satellites: z.array(z.string()),
    biomes: z.array(z.string()),
    columns: z
      .strictObject({
        lat: column,
        lon: column,
        seconds: indexColumn.describe('Time of detection, in seconds after base_time'),
        satellite: indexColumn.describe('Index in satellites'),
        municipality: indexColumn.describe('Index in municipalities'),
        biome: z.array(z.number().int().nullable()).describe('Index in biomes'),
        frp: z.array(z.number().nullable()).describe('Fire radiative power in MW'),
      })
      .describe('Parallel lists of count values: position n of each is the same hot spot'),
  }),
  meta,
});

export const status = z.strictObject({
  version: z.string(),
  hotspots: count,
  earthquakes: count.nullable(),
  warnings: count.nullable(),
  rejected_lines: count,
  rejected_entries: z.strictObject({ usp: count, inmet: count }),
  feeds: z.strictObject({ ten_minute: feed, daily: feed, earthquakes: feed, warnings: feed }),
  meta,
});

const place = {
  distance_km: z.number().optional().describe('Only when lat and lon are sent'),
  bearing_deg: z.number().int().optional().describe('From your point, clockwise from north'),
  side: z.enum(SIDES).optional(),
};

const pagination = z.strictObject({ total: count, limit: count, offset: count });

const earthquake = z.strictObject({
  id: z.string().describe('USP event id'),
  occurred_at: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  magnitude: z.number().nullable(),
  magnitude_type: z.string().nullable().describe('Scale, as USP writes it, such as mR'),
  depth_km: z.number().nullable().describe('null when USP did not determine it'),
  place: z.string().describe('As USP names it, without accents'),
  state: z.string().nullable(),
  ...place,
});

const position = z.array(z.number()).describe('[longitude, latitude]');
const ring = z.array(position);
const area = z.union([
  z.strictObject({ type: z.literal('Polygon'), coordinates: z.array(ring) }),
  z.strictObject({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(ring)) }),
]);

const weatherWarning = z.strictObject({
  id: z.number().int().describe('INMET warning id'),
  event: z.string().describe('As INMET writes it, in Portuguese'),
  severity: z.string().describe('As INMET writes it, such as Perigo Potencial'),
  level: z
    .enum(['potential_danger', 'danger', 'great_danger'])
    .nullable()
    .describe('The INMET severity as a fixed value, null if INMET adds a new one'),
  starts_at: z.string(),
  ends_at: z.string(),
  in_force: z.boolean().describe('false when the warning is announced and has not started'),
  hail: z.boolean().describe('The risk text of INMET mentions hail'),
  risks: z.array(z.string()).describe('As INMET writes them'),
  instructions: z.array(z.string()).describe('As INMET writes them'),
  area: area.describe('GeoJSON geometry'),
  states: z.array(z.string()),
  municipality_count: count,
  distance_km: z
    .number()
    .optional()
    .describe('Only when lat and lon are sent: 0 when your point is inside the area'),
  bearing_deg: z
    .number()
    .int()
    .optional()
    .describe('To the nearest edge of the area, absent when your point is inside'),
  side: z.enum(SIDES).optional(),
});

const metaOf = <T extends z.ZodRawShape>(extra: T) =>
  z.strictObject({
    generated_at: z.string(),
    ...extra,
    sources: z.array(source),
    notice: z.string(),
  });

export const earthquakeList = z.strictObject({
  data: z.array(earthquake),
  pagination,
  meta: metaOf({ window_days: count }),
});

export const warningList = z.strictObject({
  data: z.array(weatherWarning),
  pagination,
  meta: metaOf({}),
});

const section = <T extends z.ZodType>(item: T) => ({
  status: z.enum(['ok', 'partial', 'stale', 'unavailable']).describe('Same as in meta.sources'),
  source_id: z.string(),
  count: count
    .nullable()
    .describe('How many match, null when the source is unavailable: that is not zero'),
  items: z.array(item).describe('At most limit of them'),
});

export const nearby = z.strictObject({
  data: z.strictObject({
    fires: z.strictObject(section(fire)),
    earthquakes: z.strictObject(section(earthquake)),
    warnings: z.strictObject({
      ...section(weatherWarning),
      hail: z.boolean().nullable().describe('A listed or counted warning mentions hail'),
    }),
  }),
  pagination: z.strictObject({ limit: count }).describe('Rows per kind'),
  meta: metaOf({ fire_window_hours: count, earthquake_window_days: count }),
});

export const invalidQuery = z.strictObject({
  error: z.strictObject({
    code: z.literal('invalid_query'),
    message: z.string(),
    fields: z.array(z.strictObject({ field: z.string(), message: z.string() })),
  }),
});

export const unavailable = z.strictObject({
  error: z.strictObject({ code: z.literal('source_unavailable'), message: z.string() }),
  meta: z.union([
    meta,
    metaOf({ window_days: count }),
    metaOf({}),
    metaOf({ fire_window_hours: count, earthquake_window_days: count }),
  ]),
});

export function openApiSchema(schema: z.ZodType): ApiResponseSchemaHost['schema'] {
  return z.toJSONSchema(schema, { target: 'openapi-3.0' }) as ApiResponseSchemaHost['schema'];
}
