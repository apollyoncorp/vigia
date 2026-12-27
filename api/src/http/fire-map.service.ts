import { createHash } from 'node:crypto';
import { buffer } from 'node:stream/consumers';
import { constants, createBrotliCompress, createGzip } from 'node:zlib';
import { Inject, Injectable } from '@nestjs/common';
import type { Core } from '../core/index.js';
import { CORE } from './tokens.js';

export interface Prepared {
  etag: string;
  br: Buffer;
  gzip: Buffer;
}

/** The map answer, compressed once and kept until what it says changes. */
@Injectable()
export class FireMapService {
  private key: string | null = null;
  private prepared: Promise<Prepared> | null = null;

  constructor(@Inject(CORE) private readonly core: Core) {}

  /** @throws SourceUnavailableError */
  current(): Promise<Prepared> {
    // Throws when there is no data, so an old answer never stands in for that.
    const { key, build } = this.core.fires.map();
    if (key !== this.key || !this.prepared) {
      this.key = key;
      this.prepared = compress(build());
      this.prepared.catch(() => (this.key = null));
    }
    return this.prepared;
  }
}

/** Each piece goes to both compressors as it comes, so the whole text is never held. */
async function compress(pieces: Iterable<string>): Promise<Prepared> {
  const hash = createHash('sha256');
  const brotli = createBrotliCompress({
    params: { [constants.BROTLI_PARAM_QUALITY]: 5, [constants.BROTLI_PARAM_LGWIN]: 19 },
  });
  const gzip = createGzip();
  const done = Promise.all([buffer(brotli), buffer(gzip)]);
  // All written before the first await: the pieces read a store that collections change.
  for (const piece of pieces) {
    const bytes = Buffer.from(piece);
    hash.update(bytes);
    brotli.write(bytes);
    gzip.write(bytes);
  }
  brotli.end();
  gzip.end();
  const [br, gzipped] = await done;
  // Weak: the same answer in two encodings.
  return { etag: `W/"${hash.digest('base64url').slice(0, 22)}"`, br, gzip: gzipped };
}
