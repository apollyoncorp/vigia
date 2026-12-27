import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from '../src/config.js';
import type { FireMap } from '../src/core/fires.service.js';
import { createApp } from '../src/http/app.js';
import { fireList, fireMap } from '../src/http/schemas.js';
import { setup } from './helpers.js';

const CONFIG: Config = {
  port: 0,
  host: '127.0.0.1',
  clientIpHeader: null,
  requestsPerMinute: 100,
  mcpAllowedHosts: [],
  mcpAllowedOrigins: [],
  leaks: null,
};
let app: INestApplication | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function start(collected = true) {
  const context = setup();
  if (collected) await context.collect();
  app = await createApp({ config: CONFIG, core: context.core, schedule: false, quiet: true });
  await app.init();
  return { ...context, http: request(app.getHttpServer() as never) };
}

const rows = ({ data }: FireMap) =>
  data.columns.lat
    .map((latitude, i) => {
      const [code, name, state] = data.municipalities[data.columns.municipality[i]!]!;
      const biome = data.columns.biome[i]!;
      return {
        latitude,
        longitude: data.columns.lon[i]!,
        detected_at: new Date(Date.parse(data.base_time) + data.columns.seconds[i]! * 1000)
          .toISOString()
          .replace('.000Z', 'Z'),
        satellite: data.satellites[data.columns.satellite[i]!]!,
        state,
        municipality: { ibge_code: code, name },
        biome: biome === null ? null : data.biomes[biome]!,
        frp: data.columns.frp[i]!,
      };
    })
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

describe('GET /v1/fires/map', () => {
  it('holds the same hot spots as the list, in columns', async () => {
    const { http } = await start();
    const map = (await http.get('/v1/fires/map').expect(200)).body as FireMap;
    fireMap.parse(map);
    const list = fireList.parse((await http.get('/v1/fires?limit=1000').expect(200)).body);
    expect(map.data.count).toBe(list.pagination.total);
    expect(rows(map)).toEqual(
      [...list.data].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    );
    expect(map.meta.sources).toEqual(list.meta.sources);
    expect(map.meta.notice).toBe(list.meta.notice);
  });

  it('is compressed, tagged and answered with 304 while nothing changes', async () => {
    const { http } = await start();
    const first = await http.get('/v1/fires/map').set('Accept-Encoding', 'br').expect(200);
    expect(first.headers['content-encoding']).toBe('br');
    expect(first.headers['cache-control']).toBe('public, max-age=60');
    expect(first.headers['vary']).toContain('Accept-Encoding');
    expect(first.headers['access-control-allow-origin']).toBe('*');
    const etag = first.headers['etag'] as string;
    const again = await http.get('/v1/fires/map').set('If-None-Match', etag).expect(304);
    expect(again.text).toBeFalsy();
    const zipped = await http.get('/v1/fires/map').set('Accept-Encoding', 'gzip').expect(200);
    expect(zipped.headers['content-encoding']).toBe('gzip');
    expect(zipped.headers['etag']).toBe(etag);
    const plain = await http.get('/v1/fires/map').set('Accept-Encoding', 'identity').expect(200);
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.body).toEqual(first.body);
  });

  it('prepares it again when data or its state changes, and never calls a hole ok', async () => {
    const { http, inpe, clock, collect } = await start();
    const first = await http.get('/v1/fires/map').expect(200);
    const etag = first.headers['etag'] as string;

    inpe.down = true;
    await collect();
    const partial = await http.get('/v1/fires/map').set('If-None-Match', etag).expect(200);
    expect((partial.body as FireMap).meta.sources[0]).toMatchObject({ status: 'partial' });
    expect((partial.body as FireMap).meta.sources[0]?.warning).toBeDefined();

    // No new collection: the age alone turns it stale.
    clock.now += 2 * 3_600_000;
    const stale = await http
      .get('/v1/fires/map')
      .set('If-None-Match', partial.headers['etag'] as string)
      .expect(200);
    expect((stale.body as FireMap).meta.sources[0]).toMatchObject({ status: 'stale' });

    clock.now += 48 * 3_600_000;
    const gone = await http
      .get('/v1/fires/map')
      .set('If-None-Match', stale.headers['etag'] as string)
      .expect(503);
    expect(gone.body).not.toHaveProperty('data');
  });

  it('answers 503 with no data and 400 to a parameter', async () => {
    const { http } = await start(false);
    await http.get('/v1/fires/map').expect(503);
    await http.get('/v1/fires/map?uf=SP').expect(400);
  });
});
