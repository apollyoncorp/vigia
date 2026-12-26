/** The only address Vigia ever calls for fire data. No user input is part of a URL. */
export const INPE_BASE = 'https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv';

const TIMEOUT_MS = 30_000;

export interface Validators {
  etag?: string;
  lastModified?: string;
}

export type Download =
  | { kind: 'ok'; body: string; validators: Validators }
  | { kind: 'not-modified' }
  | { kind: 'not-found' };

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export async function download(
  fetchFn: FetchLike,
  path: string,
  options: { userAgent: string; maxBytes: number; validators?: Validators },
): Promise<Download> {
  const headers: Record<string, string> = { 'User-Agent': options.userAgent };
  if (options.validators?.etag) headers['If-None-Match'] = options.validators.etag;
  if (options.validators?.lastModified) {
    headers['If-Modified-Since'] = options.validators.lastModified;
  }
  const response = await fetchFn(`${INPE_BASE}/${path}`, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    if (response.status === 304) return { kind: 'not-modified' };
    if (response.status === 404) return { kind: 'not-found' };
    throw new Error(`INPE answered ${response.status} for ${path}`);
  }
  const validators: Validators = {};
  const etag = response.headers.get('etag');
  const lastModified = response.headers.get('last-modified');
  if (etag) validators.etag = etag;
  if (lastModified) validators.lastModified = lastModified;
  return { kind: 'ok', body: await readCapped(response, options.maxBytes, path), validators };
}

async function readCapped(response: Response, maxBytes: number, path: string): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const body = response.body as ReadableStream<Uint8Array> | null;
  const reader = body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error(`${path} is larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
