import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../src/config.js';
import { clientKey } from '../src/http/client-ip.js';
import { createApp } from '../src/http/app.js';
import { fireList, fireSummary, status, unavailable } from '../src/http/schemas.js';
import { BARRETOS, setup } from './helpers.js';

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

async function start(config: Partial<Config> = {}, collected = true) {
  const context = setup();
  if (collected) await context.collect();
  app = await createApp({
    config: { ...CONFIG, ...config },
    core: context.core,
    schedule: false,
    quiet: true,
  });
  await app.init();
  return { ...context, http: request(app.getHttpServer() as never) };
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

const NEAR = `/v1/fires?lat=${BARRETOS.lat}&lon=${BARRETOS.lon}&radius_km=100`;

describe('HTTP API', () => {
  it('answers near a point in the documented shape', async () => {
    const { http } = await start();
    const response = await http.get(NEAR).expect(200);
    const body = fireList.parse(response.body);
    expect(body.data).toHaveLength(3);
    expect(body.meta.sources[0]?.credit).toContain('INPE');
  });

  it('answers the summary and the status in the documented shape', async () => {
    const { http } = await start();
    fireSummary.parse((await http.get('/v1/fires/summary').expect(200)).body);
    const body = status.parse((await http.get('/v1/status').expect(200)).body);
    expect(body.hotspots).toBe(5);
  });

  it('answers 400 naming the field and the format', async () => {
    const { http } = await start();
    const response = await http.get('/v1/fires?uf=Sao%20Paulo').expect(400);
    expect(response.body).toMatchObject({
      error: {
        code: 'invalid_query',
        fields: [{ field: 'uf', message: 'Use a two letter state code, for example SP.' }],
      },
    });
  });

  it('answers 503 and no list when it has no data', async () => {
    const { http } = await start({}, false);
    const response = await http.get(NEAR).expect(503);
    unavailable.parse(response.body);
    expect(response.body).not.toHaveProperty('data');
    const health = await http.get('/v1/status').expect(200);
    const down = { status: 'unavailable' };
    expect(health.body).toMatchObject({ meta: { sources: [down, down, down] } });
  });

  it('says at the root what there is', async () => {
    const { http } = await start();
    const response = await http.get('/').expect(200);
    expect(response.body).toMatchObject({
      name: 'Vigia',
      endpoints: [
        '/v1/nearby',
        '/v1/fires',
        '/v1/fires/summary',
        '/v1/fires/map',
        '/v1/earthquakes',
        '/v1/warnings',
        '/v1/status',
        '/openapi.json',
        '/mcp',
      ],
      repository: 'https://github.com/apollyoncorp/vigia',
    });
  });

  it('publishes an OpenAPI document with the parameters', async () => {
    const { http } = await start();
    const response = await http.get('/openapi.json').expect(200);
    const { paths } = response.body as {
      paths: Record<string, { get: { parameters?: { name: string }[] } }>;
    };
    expect(Object.keys(paths).sort()).toEqual([
      '/v1/earthquakes',
      '/v1/fires',
      '/v1/fires/map',
      '/v1/fires/summary',
      '/v1/nearby',
      '/v1/status',
      '/v1/warnings',
    ]);
    expect(paths['/v1/fires']?.get.parameters?.map((p) => p.name)).toContain('radius_km');
  });

  it('opens CORS to reading only and sends security headers', async () => {
    const { http } = await start();
    const preflight = await http
      .options('/v1/fires')
      .set('Origin', 'https://example.org')
      .set('Access-Control-Request-Method', 'DELETE');
    expect(preflight.headers['access-control-allow-methods']).toBe('GET,HEAD');
    const response = await http.get(NEAR).set('Origin', 'https://example.org');
    expect(response.headers['access-control-allow-origin']).toBe('*');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
    await http.post('/v1/fires').expect(404);
  });

  it('never writes what was asked to the log', async () => {
    const written: string[] = [];
    const spies = (['stdout', 'stderr'] as const).map((stream) =>
      vi.spyOn(process[stream], 'write').mockImplementation((chunk) => {
        written.push(String(chunk));
        return true;
      }),
    );
    const { http } = await start();
    await http.get('/v1/fires?lat=-20.123456&lon=-48.654321');
    await http.get('/v1/fires?municipality=3505500&lat=oops');
    spies.forEach((spy) => spy.mockRestore());
    expect(written.join('')).not.toMatch(/20\.123456|48\.654321|3505500|oops|127\.0\.0\.1/);
  });
});

describe('rate limit', () => {
  it('counts one budget per client across routes', async () => {
    const { http } = await start({ requestsPerMinute: 3 });
    await http.get('/v1/fires').expect(200);
    await http.get('/v1/fires/summary').expect(200);
    await http.get('/v1/status').expect(200);
    const refused = await http.get('/openapi.json').expect(429);
    expect(refused.headers['retry-after']).toBeDefined();
    expect(refused.body).toMatchObject({ error: { code: 'too_many_requests' } });
  });

  it('is not fooled by forwarding headers when none is trusted', async () => {
    const { http } = await start({ requestsPerMinute: 2 });
    const codes: number[] = [];
    for (let i = 0; i < 4; i++) {
      const response = await http
        .get('/v1/status')
        .set('X-Forwarded-For', `203.0.113.${i}`)
        .set('CF-Connecting-IP', `198.51.100.${i}`)
        .set('X-Real-IP', `192.0.2.${i}`);
      codes.push(response.status);
    }
    expect(codes).toEqual([200, 200, 429, 429]);
  });

  it('believes only the named header', async () => {
    const { http } = await start({ requestsPerMinute: 1, clientIpHeader: 'cf-connecting-ip' });
    await http.get('/v1/status').set('CF-Connecting-IP', '203.0.113.1').expect(200);
    await http.get('/v1/status').set('CF-Connecting-IP', '203.0.113.2').expect(200);
    await http
      .get('/v1/status')
      .set('CF-Connecting-IP', '203.0.113.1')
      .set('X-Forwarded-For', '203.0.113.9')
      .expect(429);
  });

  it('takes the value the proxy wrote and groups IPv6 by /64', () => {
    const socket = { remoteAddress: '::ffff:10.0.0.1' };
    expect(clientKey({ headers: {}, socket }, null)).toBe('10.0.0.1');
    expect(
      clientKey(
        { headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.7' }, socket },
        'x-forwarded-for',
      ),
    ).toBe('203.0.113.7');
    expect(clientKey({ headers: { 'x-real-ip': 'not an address' }, socket }, 'x-real-ip')).toBe(
      '10.0.0.1',
    );
    const v6 = (remoteAddress: string) =>
      clientKey({ headers: {}, socket: { remoteAddress } }, null);
    expect(v6('2001:db8:1:2:aaaa::1')).toBe(v6('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'));
    expect(v6('2001:db8:1:3::1')).not.toBe(v6('2001:db8:1:2::1'));
  });
});
