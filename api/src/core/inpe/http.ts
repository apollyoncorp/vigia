import { type Download, type FetchLike, fetchText, type Validators } from '../download.js';

export type { Download, FetchLike, Validators };

/** The only address Vigia ever calls for fire data. No user input is part of a URL. */
export const INPE_BASE = 'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv';

export function download(
  fetchFn: FetchLike,
  path: string,
  options: { userAgent: string; maxBytes: number; validators?: Validators },
): Promise<Download> {
  return fetchText(fetchFn, `${INPE_BASE}/${path}`, { ...options, source: 'INPE' });
}
