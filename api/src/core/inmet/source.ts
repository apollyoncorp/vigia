import { z } from 'zod';
import { fetchText, type FetchLike } from '../download.js';
import type { Area } from '../geo/area.js';
import type { Municipalities } from '../geo/municipalities.js';
import type { Snapshot } from '../snapshot.js';
import { cleanText } from '../text.js';

/** The only address Vigia ever calls for weather warnings. No user input is part of a URL. */
export const INMET_URL = 'https://apiprevmet3.inmet.gov.br/avisos/ativos';

/** Most of the answer is one icon repeated in every warning. */
const MAX_BYTES = 32 * 1024 * 1024;
/** INMET writes Brasília time, with no daylight saving since 2019. */
const BRASILIA_OFFSET = '-03:00';

export const LEVELS = ['potential_danger', 'danger', 'great_danger'] as const;
export type Level = (typeof LEVELS)[number];
const LEVEL_BY_SEVERITY: Record<string, Level> = {
  'Perigo Potencial': 'potential_danger',
  Perigo: 'danger',
  'Grande Perigo': 'great_danger',
};

export interface Warning {
  id: number;
  event: string;
  severity: string;
  level: Level | null;
  startsAt: number;
  endsAt: number;
  hail: boolean;
  risks: string[];
  instructions: string[];
  area: Area;
  states: string[];
  municipalities: ReadonlySet<number>;
}

export async function readInmet(options: {
  fetch: FetchLike;
  userAgent: string;
  places: Municipalities;
}): Promise<Snapshot<Warning>> {
  const file = await fetchText(options.fetch, INMET_URL, {
    source: 'INMET',
    userAgent: options.userAgent,
    maxBytes: MAX_BYTES,
  });
  if (file.kind !== 'ok') throw new Error('INMET gave no list');
  return parseWarnings(file.body, options.places);
}

const lists = z.object({ hoje: z.array(z.unknown()), futuro: z.array(z.unknown()) });

const position = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const ring = z.array(position).min(4);
const geometry = z.discriminatedUnion('type', [
  z.object({ type: z.literal('Polygon'), coordinates: z.array(ring).min(1) }),
  z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(ring).min(1)).min(1) }),
]);

const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/);
const entry = z.object({
  id: z.number().int().positive(),
  descricao: z.string().min(1),
  severidade: z.string().min(1),
  inicio: localTime,
  fim: localTime,
  poligono: z.string(),
  geocodes: z.string(),
  riscos: z.array(z.string()),
  instrucoes: z.array(z.string()),
  encerrado: z.boolean().optional(),
});

export function parseWarnings(text: string, places: Municipalities): Snapshot<Warning> {
  const { hoje, futuro } = lists.parse(JSON.parse(text));
  const items = new Map<number, Warning>();
  let rejected = 0;
  const all = [...hoje, ...futuro];
  for (const raw of all) {
    const parsed = entry.safeParse(raw);
    if (parsed.success && parsed.data.encerrado) continue;
    const warning = parsed.success ? toWarning(parsed.data, places) : undefined;
    // A warning that spans today and later is listed twice.
    if (warning) items.set(warning.id, warning);
    else rejected++;
  }
  if (rejected * 2 > all.length) {
    throw new Error(`${rejected} of ${all.length} INMET warnings could not be read`);
  }
  return { items: [...items.values()], rejected };
}

function toWarning(raw: z.infer<typeof entry>, places: Municipalities): Warning | undefined {
  const startsAt = toUtc(raw.inicio);
  const endsAt = toUtc(raw.fim);
  let area: z.infer<typeof geometry>;
  try {
    area = geometry.parse(JSON.parse(raw.poligono));
  } catch {
    return undefined;
  }
  if (Number.isNaN(startsAt) || Number.isNaN(endsAt)) return undefined;
  const codes = raw.geocodes
    .split(',')
    .map((code) => code.trim())
    .filter((code) => /^\d{7}$/.test(code))
    .map(Number);
  const severity = cleanText(raw.severidade, 60);
  const risks = raw.riscos.map((risk) => cleanText(risk, 2000)).filter(Boolean);
  const states = codes.map((code) => places.get(code)?.state).filter((s) => s !== undefined);
  return {
    id: raw.id,
    event: cleanText(raw.descricao, 120),
    severity,
    level: LEVEL_BY_SEVERITY[severity] ?? null,
    startsAt,
    endsAt,
    hail: risks.some((risk) => /granizo/i.test(risk)),
    risks,
    instructions: raw.instrucoes.map((line) => cleanText(line, 2000)).filter(Boolean),
    area,
    states: [...new Set(states)].sort(),
    municipalities: new Set(codes),
  };
}

export function toUtc(local: string): number {
  return Date.parse(`${local.replace(' ', 'T')}${BRASILIA_OFFSET}`);
}
