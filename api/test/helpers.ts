import { readFileSync } from 'node:fs';
import { createCore, MESH_FILE } from '../src/core/index.js';
import type { FetchLike } from '../src/core/inpe/http.js';
import { INMET_URL } from '../src/core/inmet/source.js';
import { USP_URL } from '../src/core/usp/source.js';
import { Municipalities } from '../src/core/geo/municipalities.js';

export const places = Municipalities.fromFile(MESH_FILE);
export const NOW = Date.parse('2026-09-20T12:00:00Z');
export const BARRETOS = { lat: -20.5572, lon: -48.5678 };

export const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

const NO_ROWS_DAILY = fixture('daily.csv').split('\n')[0] + '\n';

export interface FakeInpe {
  down: boolean;
  uspDown: boolean;
  inmetDown: boolean;
  usp: string;
  inmet: string;
  requests: { url: string; headers: Record<string, string> }[];
  files: Map<string, string>;
  fetch: FetchLike;
}

function answer(down: boolean, body: string): Promise<Response> {
  if (down) return Promise.reject(new Error('connect timeout'));
  return Promise.resolve(new Response(body, { status: 200 }));
}

/** Stands in for the INPE, USP and INMET servers: no test touches the internet. */
export function fakeInpe(): FakeInpe {
  const inpe: FakeInpe = {
    down: false,
    uspDown: false,
    inmetDown: false,
    usp: fixture('usp.txt'),
    inmet: fixture('inmet.json'),
    requests: [],
    files: new Map([
      ['10min/', '<a href="focos_10min_20260920_1200.csv">x</a>'],
      ['10min/focos_10min_20260920_1200.csv', fixture('10min.csv')],
      ['diario/Brasil/focos_diario_br_20260920.csv', fixture('daily.csv')],
      ['diario/Brasil/focos_diario_br_20260919.csv', NO_ROWS_DAILY],
      ['diario/Brasil/focos_diario_br_20260918.csv', NO_ROWS_DAILY],
    ]),
    fetch: (url, init) => {
      const headers = init.headers as Record<string, string>;
      inpe.requests.push({ url, headers });
      if (url.startsWith(USP_URL)) return answer(inpe.uspDown, inpe.usp);
      if (url === INMET_URL) return answer(inpe.inmetDown, inpe.inmet);
      if (inpe.down) return Promise.reject(new Error('connect timeout'));
      const body = inpe.files.get(url.split('/focos/csv/')[1] ?? '');
      if (body === undefined) return Promise.resolve(new Response('', { status: 404 }));
      const etag = `"${body.length}"`;
      if (headers['If-None-Match'] === etag) {
        return Promise.resolve(new Response(null, { status: 304 }));
      }
      return Promise.resolve(new Response(body, { status: 200, headers: { etag } }));
    },
  };
  return inpe;
}

export function setup(inpe = fakeInpe()) {
  const clock = { now: NOW };
  const errors: string[] = [];
  const core = createCore(
    {
      // Looked up on each call, so that a test can put something in front of it.
      fetch: (url, init) => inpe.fetch(url, init),
      now: () => clock.now,
      userAgent: 'vigia-test',
      onError: (message) => errors.push(message),
    },
    places,
  );
  const collect = async () => {
    await core.collector.collect('daily');
    await core.collector.collect('tenMinute');
  };
  const collectAll = async () => {
    await collect();
    await core.usp.collect();
    await core.inmet.collect();
  };
  return { core, inpe, clock, errors, collect, collectAll };
}
