import { fetchText, type FetchLike } from '../download.js';
import type { Municipalities } from '../geo/municipalities.js';
import { STATES } from '../query.js';
import type { Snapshot } from '../snapshot.js';
import { cleanText } from '../text.js';
import { type Clock, HOUR_MS } from '../types.js';

/** The only address Vigia ever calls for tremor data. No user input is part of a URL. */
export const USP_URL = 'https://moho.iag.usp.br/fdsnws/event/1/query';
export const WINDOW_DAYS = 365;

const MAX_BYTES = 8 * 1024 * 1024;
/** A box around Brazil. What is in Brazil is decided here, not by the box. */
const BOX = 'minlatitude=-39&maxlatitude=10.5&minlongitude=-79&maxlongitude=-23';
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z?$/;
const NUMBER = /^-?\d+(\.\d+)?$/;
const ID = /^[A-Za-z0-9._-]{1,40}$/;
/** Catalog entries that are not the ground shaking by itself. */
const NOT_A_TREMOR = /blast|explosion|not existing|not locatable|sonic|anthropogenic/i;
const FUTURE_SLACK_MS = 15 * 60_000;

export interface Quake {
  id: string;
  occurredAt: number;
  lat: number;
  lon: number;
  magnitude: number | null;
  magnitudeType: string | null;
  depthKm: number | null;
  place: string;
  state: string | null;
  /** IBGE code, when the epicentre is inside a municipality. */
  municipality: number | null;
}

export async function readUsp(options: {
  fetch: FetchLike;
  now: Clock;
  userAgent: string;
  places: Municipalities;
}): Promise<Snapshot<Quake>> {
  const start = new Date(options.now() - WINDOW_DAYS * 24 * HOUR_MS).toISOString().slice(0, 10);
  const file = await fetchText(options.fetch, `${USP_URL}?starttime=${start}&${BOX}&format=text`, {
    source: 'USP',
    userAgent: options.userAgent,
    maxBytes: MAX_BYTES,
  });
  if (file.kind !== 'ok') throw new Error('USP gave no list');
  return parseCatalog(file.body, options.places, options.now());
}

/** The FDSN "text" format: one event a line, fields split by "|". */
export function parseCatalog(text: string, places: Municipalities, now: number): Snapshot<Quake> {
  const lines = text.split('\n');
  const header = (lines[0] ?? '').replace(/^#/, '').trim().split('|');
  const columns = ['EventID', 'Time', 'Latitude', 'Longitude', 'Depth/km', 'MagType', 'Magnitude'];
  const needed = [...columns, 'EventLocationName'];
  const missing = needed.filter((name) => !header.includes(name));
  if (missing.length > 0) throw new Error(`the USP list lacks ${missing.join(', ')}`);

  const items: Quake[] = [];
  let rejected = 0;
  let total = 0;
  for (const line of lines.slice(1)) {
    if (line.trim() === '') continue;
    total++;
    const cells = line.split('|');
    const field = (name: string): string => (cells[header.indexOf(name)] ?? '').trim();
    const id = field('EventID');
    const time = field('Time');
    const lat = field('Latitude');
    const lon = field('Longitude');
    const occurredAt = TIME.test(time) ? Date.parse(`${time.replace(/Z$/, '')}Z`) : NaN;
    if (
      cells.length !== header.length ||
      !ID.test(id) ||
      !NUMBER.test(lat) ||
      !NUMBER.test(lon) ||
      Math.abs(Number(lat)) > 90 ||
      Math.abs(Number(lon)) > 180 ||
      !(occurredAt <= now + FUTURE_SLACK_MS)
    ) {
      rejected++;
      continue;
    }
    if (NOT_A_TREMOR.test(field('EventType'))) continue;
    const quake = locate(cleanText(field('EventLocationName'), 120), +lat, +lon, places);
    // Outside Brazil.
    if (!quake) continue;
    const magnitude = field('Magnitude');
    const depth = field('Depth/km');
    items.push({
      id,
      occurredAt,
      lat: round(+lat, 4),
      lon: round(+lon, 4),
      magnitude: NUMBER.test(magnitude) ? round(+magnitude, 1) : null,
      magnitudeType: cleanText(field('MagType'), 12) || null,
      // USP writes 0 when an operator set the depth instead of measuring it.
      depthKm: NUMBER.test(depth) && +depth > 0 ? round(+depth, 2) : null,
      ...quake,
    });
  }
  // A year of the whole box is never empty: an empty list is a broken answer, not a calm year.
  if (total === 0) throw new Error('the USP list is empty');
  if (rejected * 2 > total) throw new Error(`${rejected} of ${total} USP lines could not be read`);
  return { items, rejected };
}

/**
 * In Brazil: the epicentre is inside the IBGE boundaries, or USP itself names a Brazilian
 * state, as it does for tremors in the sea off the coast ("Plataforma Continental/SP").
 */
function locate(
  place: string,
  lat: number,
  lon: number,
  places: Municipalities,
): Pick<Quake, 'place' | 'state' | 'municipality'> | undefined {
  const municipality = places.locate(lat, lon);
  const suffix = /\/([A-Z]{2})$/.exec(place)?.[1];
  const named = suffix && (STATES as readonly string[]).includes(suffix) ? suffix : undefined;
  const state = named ?? municipality?.state;
  if (!state) return undefined;
  return { place, state, municipality: municipality?.code ?? null };
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
