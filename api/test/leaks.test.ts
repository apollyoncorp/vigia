import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { type Config, readConfig } from '../src/config.js';
import { LIST_MAX_AGE_MS } from '../src/core/leaks/lists.js';
import { BreachIndex, type ListedBreach } from '../src/core/leaks/match.js';
import { emailHash, LEAKCHECK_URL, type LeakAnswer } from '../src/core/leaks/service.js';
import { createApp } from '../src/http/app.js';
import { EMAIL, fakeLeaks, HASH, NOT_FOUND } from './leak-helpers.js';

const ORIGIN = 'https://page.example';
const CONFIG: Config = {
  port: 0,
  host: '127.0.0.1',
  clientIpHeader: null,
  requestsPerMinute: 100,
  mcpAllowedHosts: [],
  mcpAllowedOrigins: [],
  leaks: { allowedOrigins: [ORIGIN], perMinute: 50 },
};
let app: INestApplication | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function start(config: Partial<Config> = {}, context = fakeLeaks()) {
  app = await createApp({
    config: { ...CONFIG, ...config },
    core: context.core,
    schedule: false,
    quiet: true,
  });
  await app.init();
  const http = request(app.getHttpServer() as never);
  const search = (body: object | string = { email_hash: HASH }) =>
    http
      .post('/v1/leaks/email')
      .set('Origin', ORIGIN)
      .set('Content-Type', 'application/json')
      .send(typeof body === 'string' ? body : JSON.stringify(body));
  return { ...context, http, search };
}

describe('leak search', () => {
  it('names only what a public list marks as not sensitive', async () => {
    const { search, source } = await start();
    const response = await search().expect(200);
    const body = response.body as LeakAnswer;
    expect(body.found).toBe(true);
    expect(body.leaks.map((leak) => leak.name)).toEqual([
      'Doordash.com',
      'Carhartt.com',
      'Twitter.com (scraping data)',
      'Zynga.com',
      'Dailymotion.com',
      'CouponMom / ArmorGames',
    ]);
    expect(body.leaks[0]).toMatchObject({
      date: '2026-10',
      password_listed: false,
      ids: { xposedornot: 'Doordash-2026', hibp: 'DoorDash2026' },
    });
    expect(body.leaks.find((leak) => leak.name === 'Zynga.com')?.password_listed).toBe(true);
    // Spectrum, Stealer Logs, Sencha and Learnable are in no list here.
    expect(body.unnamed.count).toBe(4);
    expect(body.unnamed.dates.every((date) => /^\d{4}-\d{2}$/.test(date))).toBe(true);
    expect(body.data_types).toContain('password');
    expect(body.notice).toContain('sensitive');
    expect(body.sources.map((s) => s.credit)[0]).toBe('Powered by LeakCheck');
    expect(response.text).not.toMatch(/fling/i);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(source.calls.map((call) => call.url)).toEqual([`${LEAKCHECK_URL}${HASH}`]);
    expect(source.calls[0]?.init.redirect).toBe('error');
    expect(source.calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends LeakCheck the hash, never the address', async () => {
    const { search, source } = await start();
    await search({ email: ` ${EMAIL.toUpperCase()} ` }).expect(200);
    expect(emailHash(EMAIL)).toBe(HASH);
    expect(source.calls.map((call) => call.url)).toEqual([`${LEAKCHECK_URL}${HASH}`]);
  });

  it('answers not found, and the same when the only breach is sensitive', async () => {
    const context = fakeLeaks();
    context.source.body = NOT_FOUND;
    const { search, source } = await start({}, context);
    const nothing = (await search().expect(200)).body as LeakAnswer;
    expect(nothing).toMatchObject({ found: false, leaks: [], data_types: [] });
    source.body = JSON.stringify({
      success: true,
      found: 1,
      fields: ['password'],
      sources: [{ name: 'Fling.com', date: '2011-03' }],
    });
    const hidden = (await search().expect(200)).body as LeakAnswer;
    expect(hidden).toEqual(nothing);
  });

  it.each([
    ['cannot be reached', { down: true }, 'source_unavailable'],
    ['fails', { status: 500 }, 'source_unavailable'],
    ['limits', { status: 429 }, 'source_limited'],
    ['answers something else', { body: '<html>' }, 'source_unavailable'],
    ['refuses the value', { body: '{"success":false,"error":"Invalid"}' }, 'source_unavailable'],
    [
      'finds with no source',
      { body: '{"success":true,"found":3,"fields":[],"sources":[]}' },
      'source_unavailable',
    ],
  ])('never says nothing was found when the source %s', async (_name, change, code) => {
    const { search, source } = await start();
    Object.assign(source, change);
    const response = await search().expect(503);
    expect(response.body).toMatchObject({ error: { code } });
    expect(response.body).not.toHaveProperty('found');
    expect(response.headers['retry-after']).toBeDefined();
  });

  it.each(['xonDown', 'hibpDown'] as const)('refuses without both lists (%s)', async (down) => {
    const context = fakeLeaks();
    context.source[down] = true;
    const { search, source, errors } = await start({}, context);
    await search().expect(503);
    expect(source.calls).toHaveLength(0);
    expect(errors.join()).toContain('list not loaded');
  });

  it('keeps a list for a week and not longer', async () => {
    const { search, source, clock } = await start();
    await search().expect(200);
    source.xonDown = true;
    source.hibpDown = true;
    clock.now += LIST_MAX_AGE_MS - 1;
    const old = (await search().expect(200)).body as LeakAnswer;
    expect(old.sources[1]?.status).toBe('stale');
    clock.now += 2;
    await search().expect(503);
  });

  it('calls LeakCheck one at a time and refuses past the queue', async () => {
    const context = fakeLeaks({ intervalMs: 120, maxWaitMs: 250 });
    await context.core.breachLists.collect();
    const started = Date.now();
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => context.core.leaks.search(HASH)),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter((r) => r.status === 'rejected').map((r): unknown => r.reason)).toEqual(
      Array.from({ length: 3 }, (): unknown => expect.objectContaining({ code: 'busy' })),
    );
    expect(Date.now() - started).toBeGreaterThanOrEqual(230);
    expect(context.source.calls).toHaveLength(3);
  });

  it('stops calling for a while after a 429', async () => {
    const { search, source, clock } = await start();
    source.status = 429;
    await search().expect(503);
    source.status = 200;
    await search().expect(503);
    expect(source.calls).toHaveLength(1);
    clock.now += 10_000;
    await search().expect(200);
  });

  it.each([
    'not json',
    '[]',
    '{}',
    '{"email":"abc"}',
    '{"email":"a@b"}',
    '{"email":"two@example.com,other@example.com"}',
    '{"email_hash":"973dfe"}',
    `{"email_hash":"${HASH}","email":"${EMAIL}"}`,
    '{"email":"test@example.com","extra":1}',
  ])('refuses %s without repeating it', async (body) => {
    const { search, source } = await start();
    const response = await search(body).expect(400);
    expect(response.body).toMatchObject({ error: { code: 'invalid_query' } });
    expect(response.text).not.toContain('example.com');
    expect(source.calls).toHaveLength(0);
  });

  it('takes JSON only and a small body', async () => {
    const { http, search, source } = await start();
    await http
      .post('/v1/leaks/email')
      .set('Origin', ORIGIN)
      .type('form')
      .send({ email: EMAIL })
      .expect(400);
    await search({ email: `${'a'.repeat(600)}@example.com` }).expect(413);
    await http.get('/v1/leaks/email').expect(404);
    await http.get(`/v1/leaks/email?email=${EMAIL}`).expect(404);
    expect(source.calls).toHaveLength(0);
  });

  it('answers only the configured origins', async () => {
    const { http, source } = await start();
    for (const origin of [undefined, 'https://other.example', 'null']) {
      const call = http.post('/v1/leaks/email').set('Content-Type', 'application/json');
      if (origin) call.set('Origin', origin);
      const response = await call.send(`{"email_hash":"${HASH}"}`).expect(403);
      expect(response.body).toMatchObject({ error: { code: 'origin_not_allowed' } });
    }
    expect(source.calls).toHaveLength(0);
    const preflight = (origin: string) =>
      http
        .options('/v1/leaks/email')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST');
    const allowed = await preflight(ORIGIN);
    expect(allowed.headers['access-control-allow-origin']).toBe(ORIGIN);
    expect(allowed.headers['access-control-allow-methods']).toBe('POST');
    const other = await preflight('https://other.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('limits each client far below the rest of the API', async () => {
    const { search, http } = await start({ leaks: { allowedOrigins: [ORIGIN], perMinute: 2 } });
    await search().expect(200);
    await search().expect(200);
    const response = await search().expect(429);
    expect(response.body).toMatchObject({ error: { code: 'too_many_requests' } });
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
    await http.get('/v1/status').expect(200);
  });

  it('is absent unless switched on, and never in the documents', async () => {
    const { search, http } = await start({ leaks: null });
    await search().expect(404);
    await app?.close();
    const on = await start();
    const openapi = await on.http.get('/openapi.json').expect(200);
    expect(openapi.text).not.toMatch(/leak/i);
    const index = await on.http.get('/').expect(200);
    expect(index.text).not.toMatch(/leak/i);
    expect(http).toBeDefined();
  });

  it('is off by default and needs the pages that may call it', () => {
    expect(readConfig({}).leaks).toBeNull();
    expect(() => readConfig({ LEAK_SEARCH: 'on' })).toThrow('LEAK_ALLOWED_ORIGINS');
    expect(() => readConfig({ LEAK_SEARCH: 'yes' })).toThrow('on or off');
    expect(() => readConfig({ LEAK_SEARCH: 'on', LEAK_ALLOWED_ORIGINS: '*' })).toThrow();
    expect(readConfig({ LEAK_SEARCH: 'on', LEAK_ALLOWED_ORIGINS: ORIGIN }).leaks).toEqual({
      allowedOrigins: [ORIGIN],
      perMinute: 5,
    });
  });
});

describe('matching a source to the lists', () => {
  const entry = (id: string, domain: string, sensitive: boolean): ListedBreach => ({
    list: 'hibp',
    id,
    names: [id],
    domain,
    year: 2020,
    sensitive,
    searchable: true,
    passwords: false,
  });
  const index = new BreachIndex([
    entry('SecretClub', 'secretclub.com', true),
    entry('Shop', 'shop.com', false),
    { ...entry('Hidden', 'hidden.com', false), searchable: false },
  ]);

  it.each([
    'secretclub.com',
    'SecretClub',
    'Secret Club (forum)',
    'board.secretclub.com',
    'secretclub.net',
    'Shop.com / SecretClub',
    'SecretClub2015',
    'Secret Club 2015',
  ])('treats %s as sensitive', (source) => {
    expect(index.isSensitive(source)).toBe(true);
  });

  it.each(['MyVidster.com', 'Knuddels'])(
    'treats %s as sensitive although the lists do not mark it',
    (source) => {
      const index = new BreachIndex([
        entry('MyVidster', 'myvidster.com', false),
        entry('Knuddels', 'knuddels.de', false),
      ]);
      expect(index.isSensitive(source)).toBe(true);
    },
  );

  it('names a source only when it is certainly the listed one', () => {
    expect(index.find('Shop.com')).toHaveLength(1);
    expect(index.find('shop')).toHaveLength(1);
    expect(index.find('shop.ru')).toHaveLength(0);
    expect(index.find('bigshop.com')).toHaveLength(0);
    expect(index.find('hidden.com')).toHaveLength(0);
  });
});
