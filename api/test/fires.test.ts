import { describe, expect, it } from 'vitest';
import { SourceUnavailableError } from '../src/core/fires.service.js';
import { InvalidQueryError } from '../src/core/query.js';
import { BARRETOS, setup } from './helpers.js';

const near = { lat: String(BARRETOS.lat), lon: String(BARRETOS.lon), radius_km: '100' };
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('collection', () => {
  it('unites both files without repeating a detection, and lets the daily one complete it', async () => {
    const { core, collect } = setup();
    await core.collector.collect('tenMinute');
    expect(core.fires.search({ municipality: '3505500' }).data).toHaveLength(1);
    expect(core.fires.search({ municipality: '3505500' }).data[0]?.biome).toBeNull();
    await collect();
    const { data } = core.fires.search({ municipality: '3505500' });
    expect(data).toHaveLength(2);
    expect(data.filter((f) => f.biome === 'Cerrado')).toHaveLength(2);
  });

  it('does not let the 10 minute file undo what the daily one said', async () => {
    const { core, collect } = setup();
    await collect();
    const same = core.fires.search(near).data.find((f) => f.longitude === -48.48);
    expect(same).toMatchObject({ biome: 'Cerrado', frp: 98.5 });
  });

  it('asks only for what it does not have yet', async () => {
    const { inpe, collect } = setup();
    await collect();
    const before = inpe.requests.length;
    await collect();
    const again = inpe.requests.slice(before);
    expect(again.filter((r) => r.url.endsWith('1200.csv'))).toEqual([]);
    expect(
      again.find((r) => r.url.includes('br_20260920'))?.headers['If-None-Match'],
    ).toBeDefined();
    expect(inpe.requests.every((r) => r.headers['User-Agent'] === 'vigia-test')).toBe(true);
    expect(inpe.requests.every((r) => r.url.startsWith('https://dataserver-coids.inpe.br/'))).toBe(
      true,
    );
  });

  it('runs one collection at a time and does not queue the same one twice', async () => {
    const { core, inpe } = setup();
    await Promise.all([
      core.collector.collect('daily'),
      core.collector.collect('daily'),
      core.collector.collect('daily'),
    ]);
    expect(inpe.requests).toHaveLength(3);
  });

  it('refuses a file that is larger than the limit', async () => {
    const { core, inpe, errors } = setup();
    inpe.files.set('10min/', 'x'.repeat(3 * 1024 * 1024));
    await core.collector.collect('tenMinute');
    expect(errors.join()).toContain('larger than');
    expect(core.collector.fetchedAt).toBeNull();
  });
});

describe('window', () => {
  it('keeps 48 hours and lets older detections go', async () => {
    const { core, clock, collect } = setup();
    await collect();
    expect(core.fires.search({}).pagination.total).toBe(5);
    clock.now += 45 * HOUR; // the 08:00 detection is now 49 hours old
    expect(core.fires.search({}).data.map((f) => f.detected_at)).not.toContain(
      '2026-09-20T08:00:00Z',
    );
    expect(core.fires.search({}).pagination.total).toBe(4);
  });

  it('narrows with since', async () => {
    const { core, collect } = setup();
    await collect();
    expect(core.fires.search({ since: '1h' }).pagination.total).toBe(3);
    expect(core.fires.search({ since: '2026-09-20T09:00:00Z' }).pagination.total).toBe(4);
    expect(core.fires.search({ since: '2026-09-20T06:00:00-03:00' }).pagination.total).toBe(4);
  });
});

describe('near a point', () => {
  it('orders by distance and says how far and to which side', async () => {
    const { core, collect } = setup();
    await collect();
    const { data } = core.fires.search(near);
    expect(data.map((f) => [f.distance_km, f.side])).toEqual([
      [9.1, 'east'],
      [13.8, 'west'],
      [27, 'south'],
    ]);
  });

  it('pages through the results', async () => {
    const { core, collect } = setup();
    await collect();
    const page = core.fires.search({ ...near, limit: '1', offset: '1' });
    expect(page.pagination).toEqual({ total: 3, limit: 1, offset: 1 });
    expect(page.data[0]?.distance_km).toBe(13.8);
  });

  it('counts for the summary', async () => {
    const { core, collect } = setup();
    await collect();
    const { data } = core.fires.summary({ uf: 'sp' });
    expect(data.total).toBe(3);
    expect(data.by_municipality).toEqual([
      { ibge_code: 3505500, name: 'Barretos', state: 'SP', count: 2 },
      { ibge_code: 3512001, name: 'Colina', state: 'SP', count: 1 },
    ]);
    expect(data.by_satellite).toContainEqual({ satellite: 'GOES-19', count: 2 });
    expect(data.by_biome).toContainEqual({ biome: null, count: 1 });
  });
});

describe('age of the data', () => {
  it('is unavailable before any collection, never an empty list', () => {
    const { core } = setup();
    expect(() => core.fires.search({})).toThrow(SourceUnavailableError);
    expect(() => core.fires.summary({})).toThrow(SourceUnavailableError);
  });

  it('stays unavailable while the source never answered', async () => {
    const { core, inpe, collect } = setup();
    inpe.down = true;
    await collect();
    expect(() => core.fires.search({})).toThrow(SourceUnavailableError);
    expect(core.fires.status().feeds.daily.consecutive_failures).toBe(1);
  });

  it('turns stale after 90 minutes and keeps serving', async () => {
    const { core, inpe, clock, collect } = setup();
    await collect();
    expect(core.fires.search({}).meta.sources[0]).toMatchObject({
      status: 'ok',
      data_as_of: '2026-09-20T11:40:00Z',
      age_seconds: 1200,
    });
    inpe.down = true;
    clock.now += 70 * MINUTE + 1000;
    await collect();
    const list = core.fires.search({});
    expect(list.meta.sources[0]?.status).toBe('stale');
    expect(list.data.length).toBeGreaterThan(0);
  });

  it('is stale when INPE answers but stops publishing', async () => {
    const { core, clock, collect } = setup();
    await collect();
    clock.now += 3 * HOUR;
    await collect();
    const source = core.fires.search({}).meta.sources[0];
    expect(source?.fetched_at).toBe('2026-09-20T15:00:00Z');
    expect(source?.status).toBe('stale');
  });

  it('is unavailable once everything it has is older than the window', async () => {
    const { core, inpe, clock, collect } = setup();
    await collect();
    inpe.down = true;
    clock.now += 49 * HOUR;
    expect(() => core.fires.search({})).toThrow(SourceUnavailableError);
  });

  it('does not count a maintenance page as a collection', async () => {
    const { core, inpe, collect } = setup();
    inpe.files = new Map([['10min/', '<html>maintenance</html>']]);
    await collect();
    expect(() => core.fires.search({})).toThrow(SourceUnavailableError);
  });
});

describe('parameters', () => {
  it.each([
    [{ uf: 'XX' }, 'uf'],
    [{ uf: ['SP', 'RJ'] }, 'uf'],
    [{ municipality: '123' }, 'municipality'],
    [{ municipality: '9999999' }, 'municipality'],
    [{ lat: '-20' }, 'lon'],
    [{ lon: '-48' }, 'lat'],
    [{ lat: '40', lon: '-48' }, 'lat'],
    [{ lat: '1e1', lon: '-48' }, 'lat'],
    [{ radius_km: '10' }, 'radius_km'],
    [{ lat: '-20', lon: '-48', radius_km: '501' }, 'radius_km'],
    [{ lat: '-20', lon: '-48', radius_km: '0' }, 'radius_km'],
    [{ since: '49h' }, 'since'],
    [{ since: '2026-09-01T00:00:00Z' }, 'since'],
    [{ since: 'yesterday' }, 'since'],
    [{ satellite: '<script>' }, 'satellite'],
    [{ limit: '1001' }, 'limit'],
    [{ offset: '-1' }, 'offset'],
    [{ url: 'http://example.org' }, 'url'],
  ])('refuses %o and names the field', (input, field) => {
    const { core } = setup();
    try {
      core.fires.search(input);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(InvalidQueryError);
      expect((error as InvalidQueryError).fields[0]?.field).toBe(field);
    }
  });
});
