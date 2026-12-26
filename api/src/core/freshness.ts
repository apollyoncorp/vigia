import { type Clock, WINDOW_MS } from './types.js';

export const STALE_AFTER_MS = 90 * 60_000;

export type SourceStatus = 'ok' | 'stale' | 'unavailable';

export interface SourceMeta {
  id: string;
  name: string;
  url: string;
  credit: string;
  fetched_at: string | null;
  data_as_of: string | null;
  age_seconds: number | null;
  status: SourceStatus;
}

export const INPE_SOURCE = {
  id: 'inpe',
  name: 'INPE, Programa Queimadas',
  url: 'https://terrabrasilis.dpi.inpe.br/queimadas/portal/',
  credit: 'Source: INPE (Instituto Nacional de Pesquisas Espaciais), Programa Queimadas.',
} as const;

export function isoSeconds(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function sourceMeta(
  source: Pick<SourceMeta, 'id' | 'name' | 'url' | 'credit'>,
  fetchedAt: number | null,
  dataAsOf: number | null,
  now: Clock,
): SourceMeta {
  const age = dataAsOf === null ? null : Math.max(0, now() - dataAsOf);
  let status: SourceStatus = 'ok';
  // Data older than the whole window means there is nothing left to answer from.
  if (fetchedAt === null || age === null || age > WINDOW_MS) status = 'unavailable';
  else if (age > STALE_AFTER_MS) status = 'stale';
  return {
    ...source,
    fetched_at: fetchedAt === null ? null : isoSeconds(fetchedAt),
    data_as_of: dataAsOf === null ? null : isoSeconds(dataAsOf),
    age_seconds: age === null ? null : Math.floor(age / 1000),
    status,
  };
}
