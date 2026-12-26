import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../src/config.js';
import { createApp } from '../src/http/app.js';
import { BARRETOS, setup } from './helpers.js';

const CONFIG: Config = {
  port: 0,
  host: '127.0.0.1',
  clientIpHeader: null,
  requestsPerMinute: 1000,
  mcpAllowedHosts: ['vigia.example'],
  mcpAllowedOrigins: ['app.example'],
  leaks: null,
};
const HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json, text/event-stream',
};
const LIST = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
let app: INestApplication | undefined;
let client: Client | undefined;

async function start(config: Partial<Config> = {}, collected = true) {
  const context = setup();
  if (collected) await context.collectAll();
  app = await createApp({
    config: { ...CONFIG, ...config },
    core: context.core,
    schedule: false,
    quiet: true,
  });
  await app.listen(0, '127.0.0.1');
  const url = new URL(`${await app.getUrl()}/mcp`);
  return { ...context, url, http: request(app.getHttpServer() as never) };
}

async function connect(url: URL, mode: 'auto' | 'legacy' = 'auto') {
  client = new Client({ name: 'test', version: '1' }, { versionNegotiation: { mode } });
  await client.connect(new StreamableHTTPClientTransport(url));
  return client;
}

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client!.callTool({ name, arguments: args });
  const [first] = result.content as { text: string }[];
  return { isError: result.isError === true, text: first!.text };
}

afterEach(async () => {
  await client?.close();
  await app?.close();
  client = undefined;
  app = undefined;
});

const NEAR = { lat: BARRETOS.lat, lon: BARRETOS.lon, radius_km: 100 };

describe('MCP', () => {
  it.each(['auto', 'legacy'] as const)('serves the six tools to a %s client', async (mode) => {
    const { url } = await start();
    const { tools } = await (await connect(url, mode)).listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'check_location',
      'get_data_status',
      'get_weather_warnings',
      'search_earthquakes',
      'search_fires',
      'summarize_fires',
    ]);
    for (const tool of tools) expect(tool.annotations?.readOnlyHint).toBe(true);
    const near = JSON.parse((await call('check_location', NEAR)).text) as {
      data: { fires: { count: number }; warnings: { count: number; items: object[] } };
    };
    expect(near.data.fires.count).toBe(3);
    expect(near.data.warnings.count).toBe(2);
    expect(near.data.warnings.items[0]).not.toHaveProperty('area');
  });

  it('answers every tool and keeps the rows short', async () => {
    const { url } = await start();
    await connect(url);
    for (const [name, args] of [
      ['search_fires', NEAR],
      ['summarize_fires', { uf: 'SP' }],
      ['search_earthquakes', { min_magnitude: 1 }],
      ['get_weather_warnings', { hail: true }],
      ['get_data_status', {}],
    ] as const) {
      const result = await call(name, args);
      expect([name, result.isError]).toEqual([name, false]);
    }
    expect((await call('search_fires', { limit: 51 })).isError).toBe(true);
    expect((await call('search_fires', { surprise: 1 })).isError).toBe(true);
    expect((await call('search_fires', { uf: 'XX' })).text).toContain('two letter state code');
    expect((await call('search_fires', { lat: 1e-7, lon: -48 })).isError).toBe(false);
  });

  it('never turns a missing source into an empty list', async () => {
    const { url } = await start({}, false);
    await connect(url);
    for (const name of ['search_fires', 'search_earthquakes', 'get_weather_warnings']) {
      const result = await call(name);
      expect(result.isError).toBe(true);
      expect(result.text).toContain('source_unavailable');
      expect(JSON.parse(result.text)).not.toHaveProperty('data');
    }
  });

  it('checks Host and Origin', async () => {
    const { http } = await start();
    const post = () => http.post('/mcp').set(HEADERS);
    await post().send(LIST).expect(200);
    await post().set('Host', 'vigia.example').send(LIST).expect(200);
    await post().set('Origin', 'https://app.example').send(LIST).expect(200);
    await post().set('Host', 'evil.example').send(LIST).expect(403);
    await post().set('Origin', 'https://evil.example').send(LIST).expect(403);
    await post().set('Origin', 'null').send(LIST).expect(403);
  });

  it('takes one small message per POST and nothing else', async () => {
    const { http } = await start();
    await http.get('/mcp').expect(405);
    await http.delete('/mcp').expect(405);
    const post = (body: string) => http.post('/mcp').set(HEADERS).send(body);
    await post(JSON.stringify([LIST, LIST])).expect(400);
    await post('{oops').expect(400);
    const large = await post(JSON.stringify({ ...LIST, pad: 'x'.repeat(20_000) })).expect(413);
    expect(large.text).not.toContain('at ');
    const listen = await post(
      JSON.stringify({ ...LIST, method: 'subscriptions/listen', params: {} }),
    );
    expect(listen.text).not.toContain('text/event-stream');
  });

  it('shares the limit of the API and ignores forged addresses', async () => {
    const { http } = await start({ requestsPerMinute: 120 });
    const codes: number[] = [];
    for (let i = 0; i < 130; i++) {
      const response = await http
        .post('/mcp')
        .set(HEADERS)
        .set('X-Forwarded-For', `203.0.113.${i}`)
        .set('CF-Connecting-IP', `198.51.100.${i}`)
        .send(LIST);
      codes.push(response.status);
    }
    expect(codes.filter((code) => code === 200)).toHaveLength(120);
    expect(codes.slice(120)).toEqual(Array(10).fill(429));
    await http.get(`/v1/nearby?lat=${BARRETOS.lat}&lon=${BARRETOS.lon}`).expect(429);
  });

  it('writes nothing of what was asked to the log', async () => {
    const written: string[] = [];
    const spies = (['stdout', 'stderr'] as const).map((stream) =>
      vi.spyOn(process[stream], 'write').mockImplementation((chunk) => {
        written.push(String(chunk));
        return true;
      }),
    );
    const { url, http } = await start();
    await connect(url);
    await call('search_fires', { lat: -20.123456, lon: -48.654321 });
    await call('search_fires', { uf: 'secretvalue' });
    await http.post('/mcp').set(HEADERS).send({ jsonrpc: '2.0', id: 1, method: 'secretmethod' });
    await http.post('/mcp').set(HEADERS).send({ secretshape: 'secretvalue' });
    spies.forEach((spy) => spy.mockRestore());
    expect(written.join('')).not.toMatch(/20\.123456|48\.654321|secret/);
  });
});
