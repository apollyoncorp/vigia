/** The only way Vigia talks to a source: fixed address, no redirects, a time limit and a size limit. */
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

/** The source answered, with a status that is no use. The message never carries the address. */
export class HttpStatusError extends Error {
  override name = 'HttpStatusError';
  constructor(
    source: string,
    readonly status: number,
  ) {
    super(`${source} answered ${status}`);
  }
}

export async function fetchText(
  fetchFn: FetchLike,
  url: string,
  options: {
    /** Name of the source, for error messages. */
    source: string;
    userAgent: string;
    maxBytes: number;
    validators?: Validators;
    timeoutMs?: number;
  },
): Promise<Download> {
  const headers: Record<string, string> = { 'User-Agent': options.userAgent };
  if (options.validators?.etag) headers['If-None-Match'] = options.validators.etag;
  if (options.validators?.lastModified) {
    headers['If-Modified-Since'] = options.validators.lastModified;
  }
  const response = await fetchFn(url, {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS),
  });
  if (response.status !== 200) {
    await response.body?.cancel();
    if (response.status === 304) return { kind: 'not-modified' };
    if (response.status === 404) return { kind: 'not-found' };
    throw new HttpStatusError(options.source, response.status);
  }
  const validators: Validators = {};
  const etag = response.headers.get('etag');
  const lastModified = response.headers.get('last-modified');
  if (etag) validators.etag = etag;
  if (lastModified) validators.lastModified = lastModified;
  return { kind: 'ok', body: await readCapped(response, options), validators };
}

async function readCapped(
  response: Response,
  { maxBytes, source }: { maxBytes: number; source: string },
): Promise<string> {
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
      throw new Error(`the ${source} file is larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}
