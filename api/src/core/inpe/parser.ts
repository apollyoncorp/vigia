import type { Municipalities } from '../geo/municipalities.js';
import type { Hotspot } from '../types.js';

export interface Parsed {
  hotspots: Hotspot[];
  /** Lines thrown away because they could not be read. */
  rejected: number;
  /** Newest detection time in the file, including points outside Brazil. */
  newest: number | null;
}

/** The file as a whole cannot be trusted. */
export class BadFileError extends Error {
  override name = 'BadFileError';
}

const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
/** INPE leaves the zero out near the equator and the meridian, as in "-.266600". */
const NUMBER = /^-?(\d{1,6}(\.\d{1,8})?|\.\d{1,8})$/;
const SATELLITE = /^[A-Za-z0-9 _.-]{1,24}$/;
/** Room for a clock that is a little ahead of ours. */
const FUTURE_SLACK_MS = 15 * 60_000;

export function parseTenMinute(text: string, places: Municipalities, now: number): Parsed {
  return parse(text, ['lat', 'lon', 'satelite', 'data'], now, (field) => {
    const point = readPoint(field('lat'), field('lon'), field('satelite'), field('data'), now);
    if (!point) return 'rejected';
    // This file covers South America and has no country column.
    const municipality = places.locate(point.lat, point.lon);
    if (!municipality) return { outside: point.detectedAt };
    return { ...point, municipality, biome: null, frp: null };
  });
}

export function parseDaily(text: string, places: Municipalities, now: number): Parsed {
  const columns = ['lat', 'lon', 'satelite', 'data_hora_gmt', 'municipio_id', 'bioma', 'frp'];
  return parse(text, columns, now, (field) => {
    const point = readPoint(
      field('lat'),
      field('lon'),
      field('satelite'),
      field('data_hora_gmt'),
      now,
    );
    if (!point) return 'rejected';
    const municipality =
      places.get(Number(field('municipio_id'))) ?? places.locate(point.lat, point.lon);
    if (!municipality) return 'rejected';
    const biome = field('bioma');
    const frp = field('frp');
    return {
      ...point,
      municipality,
      biome: biome.length > 0 && biome.length <= 40 ? biome : null,
      frp: NUMBER.test(frp) && Number(frp) >= 0 ? Number(frp) : null,
    };
  });
}

function parse(
  text: string,
  required: string[],
  now: number,
  row: (field: (name: string) => string) => Hotspot | { outside: number } | 'rejected',
): Parsed {
  const lines = text.split('\n');
  const header = (lines[0] ?? '').trim().split(',');
  const index = new Map(header.map((name, i) => [name, i]));
  const missing = required.filter((name) => !index.has(name));
  if (missing.length > 0) throw new BadFileError(`missing columns: ${missing.join(', ')}`);

  const result: Parsed = { hotspots: [], rejected: 0, newest: null };
  let total = 0;
  for (let i = 1; i < lines.length; i++) {
    const line = (lines[i] as string).trim();
    if (line === '') continue;
    total++;
    const cells = line.split(',');
    const parsed =
      cells.length === header.length
        ? row((name) => (cells[index.get(name) as number] as string).trim())
        : 'rejected';
    if (parsed === 'rejected') {
      result.rejected++;
      continue;
    }
    const at = 'outside' in parsed ? parsed.outside : parsed.detectedAt;
    result.newest = Math.max(result.newest ?? 0, Math.min(at, now));
    if (!('outside' in parsed)) result.hotspots.push(parsed);
  }
  if (total > 0 && result.rejected * 2 > total) {
    throw new BadFileError(`${result.rejected} of ${total} lines could not be read`);
  }
  return result;
}

function readPoint(
  latText: string,
  lonText: string,
  satellite: string,
  time: string,
  now: number,
): { lat: number; lon: number; satellite: string; detectedAt: number } | undefined {
  const match = TIMESTAMP.exec(time);
  if (!match || !NUMBER.test(latText) || !NUMBER.test(lonText) || !SATELLITE.test(satellite)) {
    return undefined;
  }
  const [, year, month, day, hour, minute, second] = match.map(Number);
  const detectedAt = Date.UTC(year!, month! - 1, day, hour, minute, second);
  const lat = Number(latText);
  const lon = Number(lonText);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180 || detectedAt > now + FUTURE_SLACK_MS) {
    return undefined;
  }
  return { lat, lon, satellite, detectedAt };
}
