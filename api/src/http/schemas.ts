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
      'partial: something could not be collected, so hot spots may be missing. stale: the data is more than 90 minutes old. When both apply, the status is stale and warning is present.',
    ),
  warning: z.string().optional().describe('Present when hot spots may be missing'),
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

export const status = z.strictObject({
  version: z.string(),
  hotspots: count,
  rejected_lines: count,
  feeds: z.strictObject({ ten_minute: feed, daily: feed }),
  meta,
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
  meta,
});

export function openApiSchema(schema: z.ZodType): ApiResponseSchemaHost['schema'] {
  return z.toJSONSchema(schema, { target: 'openapi-3.0' }) as ApiResponseSchemaHost['schema'];
}
