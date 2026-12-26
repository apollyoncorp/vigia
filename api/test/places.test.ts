import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from '../src/config.js';
import { insideArea, nearestEdge, type Area } from '../src/core/geo/area.js';
import { parseWarnings, toUtc } from '../src/core/inmet/source.js';
import { cleanText } from '../src/core/text.js';
import { parseCatalog } from '../src/core/usp/source.js';
import { createApp } from '../src/http/app.js';
import { earthquakeList, nearby, status, unavailable, warningList } from '../src/http/schemas.js';
import { BARRETOS, fixture, NOW, places, setup } from './helpers.js';

const CONFIG: Config = {
  port: 0,
  host: '127.0.0.1',
  clientIpHeader: null,
  requestsPerMinute: 1000,
  mcpAllowedHosts: [],
  mcpAllowedOrigins: [],
  leaks: null,
};
const HERE = `lat=${BARRETOS.lat}&lon=${BARRETOS.lon}`;
const MINUTE = 60_000;
let app: INestApplication | undefined;

async function start(before: (context: ReturnType<typeof setup>) => void = () => {}) {
  const context = setup();
  before(context);
  await context.collectAll();
  app = await createApp({ config: CONFIG, core: context.core, schedule: false, quiet: true });
  await app.init();
  return { ...context, http: request(app.getHttpServer() as never) };
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('USP catalog', () => {
  const read = (text: string) => parseCatalog(text, places, NOW);

  it('keeps what is inside Brazil or named after a state, and no quarry blast', () => {
    const { items, rejected } = read(fixture('usp.txt'));
    expect(rejected).toBe(0);
    expect(items.map((q) => q.id)).toEqual(['usp2026aaaa', 'usp2026aaab', 'usp2025aaae']);
    expect(items[0]).toMatchObject({
      occurredAt: Date.parse('2026-09-10T03:00:00.500Z'),
      magnitude: 1.2,
      depthKm: 0.03,
      state: 'SP',
      municipality: 3505500,
    });
    // In the sea, and with a depth an operator set.
    expect(items[1]).toMatchObject({ state: 'SP', municipality: null, depthKm: null });
  });

  it('takes an empty or unreadable list for a failure, never for a calm year', () => {
    const header = fixture('usp.txt').split('\n')[0]!;
    expect(() => read('')).toThrow();
    expect(() => read(`${header}\n`)).toThrow(/empty/);
    expect(() => read(`${header}\nbroken\nbroken\n`)).toThrow(/could not be read/);
    expect(read(`${fixture('usp.txt')}broken\n`).rejected).toBe(1);
  });

  it('strips markup from the text of a source', () => {
    expect(cleanText('<img src=x onerror=alert(1)>Rio <<b>> &amp; mar\n', 80)).toBe('Rio & mar');
    expect(cleanText('a < b', 80)).toBe('a b');
  });
});

describe('INMET warnings', () => {
  it('reads Brasilia time', () => {
    expect(new Date(toUtc('2026-09-20 23:59')).toISOString()).toBe('2026-09-21T02:59:00.000Z');
    expect(new Date(toUtc('2026-01-01 00:00')).toISOString()).toBe('2026-01-01T03:00:00.000Z');
  });

  it('lists each warning once, with hail and states', () => {
    const { items, rejected } = parseWarnings(fixture('inmet.json'), places);
    expect(rejected).toBe(0);
    expect(items.map((w) => [w.id, w.hail, w.level])).toEqual([
      [1, true, 'danger'],
      [2, false, 'potential_danger'],
      [3, false, 'potential_danger'],
      [4, true, 'great_danger'],
    ]);
    expect(items[0]).toMatchObject({ states: ['SP'], instructions: ['Evite árvores .'] });
  });

  it('counts a warning it cannot read, and fails when most are unreadable', () => {
    const data = JSON.parse(fixture('inmet.json')) as { hoje: Record<string, unknown>[] };
    data.hoje[0]!['poligono'] = 'not a polygon';
    expect(parseWarnings(JSON.stringify(data), places).rejected).toBe(1);
    expect(() => parseWarnings('{"hoje":[{}],"futuro":[]}', places)).toThrow();
    expect(() => parseWarnings('[]', places)).toThrow();
    expect(parseWarnings('{"hoje":[],"futuro":[]}', places).items).toEqual([]);
  });

  it('measures to an area', () => {
    const square: Area = {
      type: 'Polygon',
      coordinates: [
        [
          [-49, -21],
          [-48, -21],
          [-48, -20],
          [-49, -20],
          [-49, -21],
        ],
      ],
    };
    expect(insideArea(square, -20.5, -48.5)).toBe(true);
    expect(insideArea(square, -20.5, -47)).toBe(false);
    const edge = nearestEdge(square, -20.5, -47);
    expect(edge.lon).toBeCloseTo(-48, 5);
    expect(edge.km).toBeCloseTo(104.2, 0);
  });
});

describe('earthquakes and warnings over HTTP', () => {
  it('filters tremors by point, days, magnitude and state', async () => {
    const { http } = await start();
    const all = earthquakeList.parse((await http.get('/v1/earthquakes').expect(200)).body);
    expect(all.data.map((q) => q.id)).toEqual(['usp2026aaaa', 'usp2026aaab', 'usp2025aaae']);
    const near = earthquakeList.parse(
      (await http.get(`/v1/earthquakes?${HERE}&radius_km=50`).expect(200)).body,
    );
    expect(near.data).toMatchObject([{ id: 'usp2026aaaa', side: 'northeast' }]);
    for (const [query, total] of [
      ['days=30', 1],
      ['min_magnitude=3', 1],
      ['uf=rj', 1],
      ['days=365&limit=1&offset=1', 3],
    ] as const) {
      const response = await http.get(`/v1/earthquakes?${query}`).expect(200);
      expect(earthquakeList.parse(response.body).pagination.total).toBe(total);
    }
    await http.get('/v1/earthquakes?days=366').expect(400);
    await http.get('/v1/earthquakes?lat=1').expect(400);
  });

  it('lists warnings not yet over, and filters them', async () => {
    const { http } = await start();
    const get = async (query: string) =>
      warningList.parse((await http.get(`/v1/warnings${query}`).expect(200)).body).data;
    expect((await get('')).map((w) => w.id)).toEqual([4, 1, 2]);
    expect((await get('?hail=true')).map((w) => w.id)).toEqual([4, 1]);
    expect((await get('?uf=DF')).map((w) => w.id)).toEqual([2]);
    expect((await get('?municipality=3505500')).map((w) => w.id)).toEqual([1]);
    const near = await get(`?${HERE}&radius_km=100`);
    expect(near.map((w) => [w.id, w.in_force])).toEqual([
      [1, true],
      [4, false],
    ]);
    expect(near[0]?.distance_km).toBe(0);
    expect(near[0]).not.toHaveProperty('bearing_deg');
    expect(near[1]).toMatchObject({ side: 'west' });
    await http.get('/v1/warnings?hail=yes').expect(400);
    await http.get('/v1/warnings?event=x').expect(400);
  });

  it('drops a warning when it ends, even if INMET stops answering', async () => {
    const { http, clock, inpe, core } = await start();
    inpe.inmetDown = true;
    await core.inmet.collect();
    clock.now = toUtc('2026-09-20 23:59') - 1;
    const source = () => core.warnings.source().status;
    expect(source()).toBe('unavailable');
    // Back up with the same old list.
    inpe.inmetDown = false;
    await core.inmet.collect();
    expect((await http.get('/v1/warnings?municipality=3505500')).body).toMatchObject({
      pagination: { total: 1 },
    });
    clock.now = toUtc('2026-09-21 00:00');
    expect((await http.get('/v1/warnings?municipality=3505500')).body).toMatchObject({
      pagination: { total: 0 },
    });
  });

  it('marks old or partial data, and gives up on it in time', async () => {
    const { clock, core, inpe } = await start();
    const at = (minutes: number) => {
      clock.now = NOW + minutes * MINUTE;
      return [core.quakes.source().status, core.warnings.source().status];
    };
    expect(at(29)).toEqual(['ok', 'ok']);
    expect(at(31)).toEqual(['ok', 'stale']);
    expect(at(61)).toEqual(['stale', 'stale']);
    expect(at(181)).toEqual(['stale', 'unavailable']);
    expect(at(24 * 60 + 1)).toEqual(['unavailable', 'unavailable']);
    at(0);
    inpe.uspDown = inpe.inmetDown = true;
    await core.usp.collect();
    await core.inmet.collect();
    expect(at(1)).toEqual(['partial', 'partial']);
    expect(core.warnings.source().warning).toContain('warnings');
  });

  it('answers 503 and no list without data', async () => {
    const { http } = await start(({ inpe }) => (inpe.uspDown = inpe.inmetDown = true));
    for (const path of ['/v1/earthquakes', '/v1/warnings']) {
      const response = await http.get(path).expect(503);
      unavailable.parse(response.body);
      expect(response.body).not.toHaveProperty('data');
    }
    const health = status.parse((await http.get('/v1/status').expect(200)).body);
    expect([health.earthquakes, health.warnings]).toEqual([null, null]);
  });
});

describe('nearby', () => {
  const get = async (http: Awaited<ReturnType<typeof start>>['http'], query = HERE) =>
    nearby.parse((await http.get(`/v1/nearby?${query}&radius_km=100`).expect(200)).body);

  it('puts the three kinds around a point', async () => {
    const { http } = await start();
    const body = await get(http);
    const { fires, earthquakes, warnings } = body.data;
    expect([fires.count, earthquakes.count, warnings.count]).toEqual([3, 1, 2]);
    expect(warnings.hail).toBe(true);
    expect(body.meta.sources.map((s) => [s.id, s.status])).toEqual([
      ['inpe', 'ok'],
      ['usp', 'ok'],
      ['inmet', 'ok'],
    ]);
  });

  it.each([
    ['down', 'fires', 0],
    ['uspDown', 'earthquakes', 1],
    ['inmetDown', 'warnings', 2],
  ] as const)('says %s is missing instead of saying zero', async (switchName, kind, index) => {
    const { http } = await start(({ inpe }) => (inpe[switchName] = true));
    const body = await get(http);
    expect(body.data[kind]).toMatchObject({ status: 'unavailable', count: null, items: [] });
    expect(body.meta.sources[index]?.status).toBe('unavailable');
    const others = (['fires', 'earthquakes', 'warnings'] as const).filter((k) => k !== kind);
    for (const other of others) expect(body.data[other].count).toBeGreaterThan(0);
    if (kind === 'warnings') expect(body.data.warnings.hail).toBeNull();
  });

  it('answers 503 when all three are down', async () => {
    const { http } = await start(({ inpe }) => (inpe.down = inpe.uspDown = inpe.inmetDown = true));
    unavailable.parse((await http.get(`/v1/nearby?${HERE}`).expect(503)).body);
  });

  it('takes a municipality or a point', async () => {
    const { http } = await start();
    const body = nearby.parse(
      (await http.get('/v1/nearby?municipality=3505500&limit=1').expect(200)).body,
    );
    expect(body.data.earthquakes.count).toBe(1);
    expect(body.data.warnings.count).toBe(1);
    expect(body.data.fires.items.length).toBeLessThanOrEqual(1);
    for (const query of ['', `municipality=3505500&${HERE}`, 'radius_km=5', 'limit=101&lat=-1']) {
      await http.get(`/v1/nearby?${query}`).expect(400);
    }
  });
});

describe('unreadable lines in an INPE file', () => {
  it('mark the data partial until the file is read whole or leaves the window', async () => {
    const context = setup();
    const name = '10min/focos_10min_20260920_1200.csv';
    context.inpe.files.set(name, `${fixture('10min.csv')}broken\n`);
    await context.collect();
    expect(context.core.fires.status().meta.sources[0]?.status).toBe('partial');
    context.clock.now = NOW + 49 * 60 * MINUTE;
    context.inpe.files.set('10min/', '<a href="focos_10min_20260922_1200.csv">x</a>');
    context.inpe.files.set(
      '10min/focos_10min_20260922_1200.csv',
      fixture('10min.csv').split('\n')[0]!,
    );
    for (const day of ['20260922', '20260921', '20260920']) {
      context.inpe.files.set(
        `diario/Brasil/focos_diario_br_${day}.csv`,
        `${fixture('daily.csv').split('\n')[0]}\n`,
      );
    }
    await context.collect();
    expect(context.core.collector.incomplete).toBe(false);
  });
});
