import { z } from 'zod';
import { type Clock, HOUR_MS, WINDOW_HOURS, WINDOW_MS } from './types.js';

export const DEFAULT_RADIUS_KM = 50;
export const MAX_RADIUS_KM = 500;
export const DEFAULT_LIMIT = 100;
export const MAX_LIMIT = 1000;
export const MAX_DAYS = 365;
export const DEFAULT_NEARBY_LIMIT = 20;
export const MAX_NEARBY_LIMIT = 100;
// prettier-ignore
export const STATES = [
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
  'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
] as const;

/** Brazil and some 500 km around it. Outside this there is no data, so an empty answer would mislead. */
const LAT_RANGE = [-39, 10.5] as const;
const LON_RANGE = [-79, -23] as const;
/** A caller that computes "now minus 48 hours" arrives a moment late. */
const SINCE_SLACK_MS = 5 * 60_000;

export interface FireQuery {
  state?: (typeof STATES)[number];
  municipality?: number;
  near?: { lat: number; lon: number; radiusKm: number };
  since?: number;
  satellite?: string;
  limit: number;
  offset: number;
}

export interface FieldError {
  field: string;
  message: string;
}

export class InvalidQueryError extends Error {
  override name = 'InvalidQueryError';
  constructor(readonly fields: FieldError[]) {
    super('Some parameters are not valid.');
  }
}

function decimal(min: number, max: number, message: string) {
  return z
    .string()
    .regex(/^-?\d{1,3}(\.\d{1,10})?$/, message)
    .transform(Number)
    .pipe(z.number().min(min, message).max(max, message));
}

function whole(min: number, max: number, message: string) {
  return z
    .string()
    .regex(/^\d{1,7}$/, message)
    .transform(Number)
    .pipe(z.number().min(min, message).max(max, message));
}

const MESSAGES = {
  uf: 'Use a two letter state code, for example SP.',
  municipality: 'Use the 7 digit IBGE code, for example 3505500 for Barretos.',
  lat: `Use decimal degrees from ${LAT_RANGE[0]} to ${LAT_RANGE[1]} (Brazil), for example -20.5572.`,
  lon: `Use decimal degrees from ${LON_RANGE[0]} to ${LON_RANGE[1]} (Brazil), for example -48.5678.`,
  radius_km: `Use kilometers, more than 0 and up to ${MAX_RADIUS_KM}, for example 100.`,
  since: `Use hours back, from 1h to ${WINDOW_HOURS}h, or a time such as 2026-09-21T12:00:00Z inside the last ${WINDOW_HOURS} hours.`,
  satellite: 'Use a satellite name as INPE writes it, for example GOES-19.',
  limit: `Use a whole number from 1 to ${MAX_LIMIT}.`,
  offset: 'Use a whole number, 0 or more.',
  days: `Use days back, from 1 to ${MAX_DAYS}, for example 30.`,
  min_magnitude: 'Use a magnitude, for example 3 or 2.5.',
  hail: 'Use true or false.',
  nearby_limit: `Use a whole number from 1 to ${MAX_NEARBY_LIMIT}.`,
};

const uf = z
  .string()
  .transform((value) => value.toUpperCase())
  .pipe(z.enum(STATES, MESSAGES.uf))
  .optional();
const municipality = z
  .string()
  .regex(/^\d{7}$/, MESSAGES.municipality)
  .transform(Number)
  .optional();
const point = {
  lat: decimal(...LAT_RANGE, MESSAGES.lat).optional(),
  lon: decimal(...LON_RANGE, MESSAGES.lon).optional(),
  radius_km: decimal(0.001, MAX_RADIUS_KM, MESSAGES.radius_km).optional(),
};

const schema = z.strictObject({
  uf,
  municipality,
  ...point,
  since: z.string().max(40).optional(),
  satellite: z
    .string()
    .regex(/^[A-Za-z0-9 _.-]{1,24}$/, MESSAGES.satellite)
    .optional(),
  limit: whole(1, MAX_LIMIT, MESSAGES.limit).optional(),
  offset: whole(0, 1_000_000, MESSAGES.offset).optional(),
});

export type QueryField = keyof typeof MESSAGES;

interface Options {
  now: Clock;
  hasMunicipality: (code: number) => boolean;
}

export function parseFireQuery(input: unknown, options: Options): FireQuery {
  const raw = read(schema, input);
  const errors: FieldError[] = [];
  const query: FireQuery = { limit: raw.limit ?? DEFAULT_LIMIT, offset: raw.offset ?? 0 };

  if (raw.uf) query.state = raw.uf;
  if (raw.satellite) query.satellite = raw.satellite.toUpperCase();
  const code = readMunicipality(raw.municipality, options, errors);
  if (code !== undefined) query.municipality = code;
  const near = readPoint(raw, errors);
  if (near) query.near = near;
  if (raw.since !== undefined) {
    const since = readSince(raw.since, options.now());
    if (since === undefined) errors.push({ field: 'since', message: MESSAGES.since });
    else query.since = since;
  }
  if (errors.length > 0) throw new InvalidQueryError(errors);
  return query;
}

export interface PlaceQuery {
  state?: (typeof STATES)[number];
  near?: { lat: number; lon: number; radiusKm: number };
  limit: number;
  offset: number;
}

export interface QuakeQuery extends PlaceQuery {
  days: number;
  minMagnitude?: number;
}

const page = {
  limit: whole(1, MAX_LIMIT, MESSAGES.limit).optional(),
  offset: whole(0, 1_000_000, MESSAGES.offset).optional(),
};

const quakeSchema = z.strictObject({
  uf,
  ...point,
  days: whole(1, MAX_DAYS, MESSAGES.days).optional(),
  min_magnitude: decimal(-2, 10, MESSAGES.min_magnitude).optional(),
  ...page,
});

export function parseQuakeQuery(input: unknown): QuakeQuery {
  const raw = read(quakeSchema, input);
  const errors: FieldError[] = [];
  const query: QuakeQuery = {
    days: raw.days ?? MAX_DAYS,
    limit: raw.limit ?? DEFAULT_LIMIT,
    offset: raw.offset ?? 0,
  };
  if (raw.uf) query.state = raw.uf;
  if (raw.min_magnitude !== undefined) query.minMagnitude = raw.min_magnitude;
  const near = readPoint(raw, errors);
  if (near) query.near = near;
  if (errors.length > 0) throw new InvalidQueryError(errors);
  return query;
}

export interface WarningQuery extends PlaceQuery {
  municipality?: number;
  hail?: boolean;
}

const warningSchema = z.strictObject({
  uf,
  municipality,
  ...point,
  hail: z.enum(['true', 'false'], MESSAGES.hail).optional(),
  ...page,
});

export function parseWarningQuery(input: unknown, options: Options): WarningQuery {
  const raw = read(warningSchema, input);
  const errors: FieldError[] = [];
  const query: WarningQuery = { limit: raw.limit ?? DEFAULT_LIMIT, offset: raw.offset ?? 0 };
  if (raw.uf) query.state = raw.uf;
  if (raw.hail) query.hail = raw.hail === 'true';
  const code = readMunicipality(raw.municipality, options, errors);
  if (code !== undefined) query.municipality = code;
  const near = readPoint(raw, errors);
  if (near) query.near = near;
  if (errors.length > 0) throw new InvalidQueryError(errors);
  return query;
}

/** A point with a radius, or a municipality: one of the two. */
export type NearbyQuery = { limit: number } & (
  { near: { lat: number; lon: number; radiusKm: number } } | { municipality: number }
);

const nearbySchema = z.strictObject({
  municipality,
  ...point,
  limit: whole(1, MAX_NEARBY_LIMIT, MESSAGES.nearby_limit).optional(),
});

export function parseNearbyQuery(input: unknown, options: Options): NearbyQuery {
  const raw = read(nearbySchema, input);
  const errors: FieldError[] = [];
  const limit = raw.limit ?? DEFAULT_NEARBY_LIMIT;
  const code = readMunicipality(raw.municipality, options, errors);
  const near = readPoint(raw, errors);
  if (raw.municipality !== undefined && (raw.lat !== undefined || raw.lon !== undefined)) {
    errors.push({ field: 'municipality', message: 'Send a municipality or a point, not both.' });
  } else if (raw.municipality === undefined && errors.length === 0 && !near) {
    errors.push({ field: 'lat', message: 'Send lat and lon, or a municipality.' });
  }
  if (errors.length > 0) throw new InvalidQueryError(errors);
  return near ? { limit, near } : { limit, municipality: code! };
}

function read<T extends z.ZodObject>(shape: T, input: unknown): z.output<T> {
  const result = shape.safeParse(input);
  if (!result.success) {
    throw new InvalidQueryError(fieldErrors(result.error, Object.keys(shape.shape)));
  }
  return result.data;
}

function readMunicipality(
  code: number | undefined,
  options: Options,
  errors: FieldError[],
): number | undefined {
  if (code === undefined || options.hasMunicipality(code)) return code;
  errors.push({ field: 'municipality', message: `Unknown code. ${MESSAGES.municipality}` });
  return undefined;
}

function readPoint(
  raw: { lat?: number | undefined; lon?: number | undefined; radius_km?: number | undefined },
  errors: FieldError[],
): { lat: number; lon: number; radiusKm: number } | undefined {
  if (raw.lat !== undefined && raw.lon !== undefined) {
    return { lat: raw.lat, lon: raw.lon, radiusKm: raw.radius_km ?? DEFAULT_RADIUS_KM };
  }
  if (raw.lat !== undefined)
    errors.push({ field: 'lon', message: `Send it with lat. ${MESSAGES.lon}` });
  else if (raw.lon !== undefined)
    errors.push({ field: 'lat', message: `Send it with lon. ${MESSAGES.lat}` });
  else if (raw.radius_km !== undefined)
    errors.push({ field: 'radius_km', message: 'Send it with lat and lon.' });
  return undefined;
}

function readSince(value: string, now: number): number | undefined {
  const hours = /^(\d{1,2})h$/.exec(value);
  if (hours) {
    const count = Number(hours[1]);
    return count >= 1 && count <= WINDOW_HOURS ? now - count * HOUR_MS : undefined;
  }
  if (!z.iso.datetime({ offset: true }).safeParse(value).success) return undefined;
  const time = Date.parse(value);
  if (time < now - WINDOW_MS - SINCE_SLACK_MS || time > now + SINCE_SLACK_MS) return undefined;
  return time;
}

function fieldErrors(error: z.ZodError, parameters: string[]): FieldError[] {
  return error.issues.flatMap((issue) => {
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => ({
        field: key,
        message: `Unknown parameter. The parameters are ${parameters.join(', ')}.`,
      }));
    }
    const field = String(issue.path[0] ?? 'query');
    if (issue.code === 'invalid_type' && field in MESSAGES) {
      return [{ field, message: `Send it once. ${MESSAGES[field as QueryField]}` }];
    }
    return [{ field, message: issue.message }];
  });
}
