import { type Clock, HOUR_MS, WINDOW_MS } from './types.js';

export interface Limits {
  /** Older than this, the data is stale. */
  staleAfterMs: number;
  /** Older than this, there is nothing left to answer from. */
  unavailableAfterMs: number;
  warning: string;
}

/** From best to worst: ok, partial, stale, unavailable. */
export type SourceStatus = 'ok' | 'partial' | 'stale' | 'unavailable';

const incompleteWarning = (items: string) =>
  `Part of the data could not be collected. There may be ${items} that are not listed.`;

export const INCOMPLETE_WARNING = incompleteWarning('hot spots');

/** Fire: older than the whole window of 48 hours, there is nothing left. */
export const FIRE_LIMITS: Limits = {
  staleAfterMs: 90 * 60_000,
  unavailableAfterMs: WINDOW_MS,
  warning: INCOMPLETE_WARNING,
};

export const TREMOR_LIMITS: Limits = {
  staleAfterMs: 60 * 60_000,
  unavailableAfterMs: 24 * HOUR_MS,
  warning: incompleteWarning('tremors'),
};

/** A new warning can be out at any moment, so an old list stops counting soon. */
export const WARNING_LIMITS: Limits = {
  staleAfterMs: 30 * 60_000,
  unavailableAfterMs: 3 * HOUR_MS,
  warning: incompleteWarning('warnings'),
};

export interface SourceMeta {
  id: string;
  name: string;
  url: string;
  credit: string;
  fetched_at: string | null;
  data_as_of: string | null;
  age_seconds: number | null;
  status: SourceStatus;
  /** Present whenever something is missing, also when the status is stale. */
  warning?: string;
}

export const INPE_SOURCE = {
  id: 'inpe',
  name: 'INPE, Programa Queimadas',
  url: 'https://terrabrasilis.dpi.inpe.br/queimadas/portal/',
  credit: 'Source: INPE (Instituto Nacional de Pesquisas Espaciais), Programa Queimadas.',
} as const;

export const USP_SOURCE = {
  id: 'usp',
  name: 'Centro de Sismologia, USP',
  url: 'https://www.moho.iag.usp.br/',
  credit: 'Source: Centro de Sismologia da USP and Rede Sismografica Brasileira.',
} as const;

export const INMET_SOURCE = {
  id: 'inmet',
  name: 'INMET, Alert-AS',
  url: 'https://avisos.inmet.gov.br/',
  credit: 'Source: INMET (Instituto Nacional de Meteorologia).',
} as const;

export function isoSeconds(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function sourceMeta(
  source: Pick<SourceMeta, 'id' | 'name' | 'url' | 'credit'>,
  fetchedAt: number | null,
  dataAsOf: number | null,
  incomplete: boolean,
  now: Clock,
  limits: Limits = FIRE_LIMITS,
): SourceMeta {
  const age = dataAsOf === null ? null : Math.max(0, now() - dataAsOf);
  let status: SourceStatus = incomplete ? 'partial' : 'ok';
  if (fetchedAt === null || age === null || age > limits.unavailableAfterMs) {
    status = 'unavailable';
  } else if (age > limits.staleAfterMs) status = 'stale';
  return {
    ...source,
    fetched_at: fetchedAt === null ? null : isoSeconds(fetchedAt),
    data_as_of: dataAsOf === null ? null : isoSeconds(dataAsOf),
    age_seconds: age === null ? null : Math.floor(age / 1000),
    status,
    ...(incomplete && status !== 'unavailable' && { warning: limits.warning }),
  };
}

/** There is nothing trustworthy to answer with. Never to be turned into an empty list. */
export class SourceUnavailableError<M extends object = object> extends Error {
  override name = 'SourceUnavailableError';
  constructor(
    message: string,
    readonly meta: M,
  ) {
    super(message);
  }
}
