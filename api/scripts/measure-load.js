// Memory and response time with 48 hours of INPE daily data.
// Usage: npm run build && node --expose-gc scripts/measure-load.js <day1.csv> <day2.csv>
import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { createCore } from '../dist/core/index.js';
import { createApp } from '../dist/http/app.js';

const mb = () => {
  globalThis.gc?.();
  return Math.round(process.memoryUsage().rss / 1024 / 1024);
};

// Takes two consecutive days, oldest first. To cut them out of a monthly file:
//   awk -F, 'NR==1 || index($4,"2026-09-21")==1' focos_mensal_br_202609.csv > 20260921.csv
const inputs = process.argv.slice(2);
const files = new Map();
const days = [];
for (const path of inputs) {
  const body = readFileSync(path, 'utf8');
  const day = body.split('\n', 2)[1].split(',')[3].slice(0, 10);
  days.push(day);
  files.set(`focos_diario_br_${day.replaceAll('-', '')}.csv`, body);
}
const [first, second] = days;
const now = Date.parse(`${second}T23:59:59Z`);

const core = createCore({
  now: () => now,
  userAgent: 'vigia-measure',
  fetch: (url) => {
    const body = files.get(url.split('/').at(-1));
    return Promise.resolve(new Response(body ?? '', { status: body ? 200 : 404 }));
  },
  onError: console.error,
});
const before = mb();
let started = performance.now();
await core.collector.collect('daily');
console.log(`${first} and ${second}: ${core.fires.status().hotspots} hot spots in the window`);
console.log(`parsed in ${Math.round(performance.now() - started)} ms`);
files.clear();
console.log(`memory (RSS): ${before} MB before, ${mb()} MB after`);

const app = await createApp({
  config: { port: 0, host: '127.0.0.1', clientIpHeader: null, requestsPerMinute: 1_000_000 },
  core,
  schedule: false,
  quiet: true,
});
await app.listen(0, '127.0.0.1');
const base = await app.getUrl();
// Sinop (MT) sits in the burning arc; Barretos (SP) is a typical inland city.
for (const path of [
  '/v1/fires?lat=-11.86&lon=-55.5&radius_km=50',
  '/v1/fires?lat=-11.86&lon=-55.5&radius_km=500',
  '/v1/fires?lat=-20.5572&lon=-48.5678&radius_km=100',
  '/v1/fires',
  '/v1/fires/summary',
]) {
  const times = [];
  let total;
  for (let i = 0; i < 50; i++) {
    started = performance.now();
    const body = await (await fetch(base + path)).json();
    times.push(performance.now() - started);
    total = body.pagination?.total ?? body.data.total;
  }
  times.sort((a, b) => a - b);
  console.log(
    `${path}  matches ${total}  median ${times[24].toFixed(1)} ms  p95 ${times[47].toFixed(1)} ms`,
  );
}
console.log(`memory (RSS) after the requests: ${mb()} MB`);
await app.close();
