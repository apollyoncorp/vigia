import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { EMAIL, HASH } from './leak-helpers.js';

const root = fileURLToPath(new URL('..', import.meta.url));
// A direct child of api/, so that the built server finds package.json and data/ as dist/ does.
const built = join(root, 'dist-test');
const scratch = mkdtempSync(join(tmpdir(), 'vigia-'));
const ORIGIN = 'https://page.example';

afterAll(() => {
  rmSync(built, { recursive: true, force: true });
  rmSync(scratch, { recursive: true, force: true });
});

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(typeof address === 'object' && address ? address.port : 0));
    });
  });

describe('the whole output of the server', () => {
  it('never carries the address or its hash', { timeout: 60_000 }, async () => {
    execFileSync(
      process.execPath,
      [
        join(root, 'node_modules/typescript/bin/tsc'),
        '-p',
        'tsconfig.build.json',
        '--outDir',
        built,
      ],
      { cwd: root },
    );
    const outgoing = join(scratch, 'outgoing.txt');
    writeFileSync(outgoing, '');
    const port = await freePort();
    const server = spawn(
      process.execPath,
      ['--import', './test/fixtures/leak-preload.mjs', join(built, 'main.js')],
      {
        cwd: root,
        env: {
          PATH: process.env['PATH'],
          PORT: String(port),
          HOST: '127.0.0.1',
          LEAK_SEARCH: 'on',
          LEAK_ALLOWED_ORIGINS: ORIGIN,
          LEAK_LIMIT_PER_MINUTE: '9',
          OUTGOING_FILE: outgoing,
        },
      },
    );
    let output = '';
    server.stdout.on('data', (chunk) => (output += String(chunk)));
    server.stderr.on('data', (chunk) => (output += String(chunk)));
    const closed = new Promise((resolve) => server.on('close', resolve));

    const statuses: number[] = [];
    try {
      await expect.poll(() => output, { timeout: 20_000 }).toContain('listening on');
      const post = async (body: string, origin = ORIGIN, query = '') => {
        const response = await fetch(`http://127.0.0.1:${port}/v1/leaks/email${query}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: origin },
          body,
        });
        await response.text();
        statuses.push(response.status);
      };
      const email = JSON.stringify({ email: EMAIL });
      await post(email); // found
      await post(email); // the source cannot be reached
      await post(email); // it fails
      await post(JSON.stringify({ email_hash: HASH })); // it answers a web page
      await post(`{"email":"${EMAIL}"`); // broken JSON
      await post(JSON.stringify({ email: `${EMAIL}, ${EMAIL}` }));
      await post(JSON.stringify({ email: EMAIL.repeat(40) })); // too large
      await post(email, 'https://other.example');
      await post(email, ORIGIN, `?email=${EMAIL}`);
      await post(email); // found again, the ninth of the minute
      await post(email); // past the limit
    } finally {
      server.kill('SIGTERM');
      await closed;
    }

    expect(statuses).toEqual([200, 503, 503, 503, 400, 400, 413, 403, 200, 200, 429]);
    expect(output).not.toMatch(/test@|test%40|example\.com|973dfe/i);
    const calls = readFileSync(outgoing, 'utf8').split('\n').filter(Boolean);
    const searches = calls.filter((url) => url.startsWith('https://leakcheck.io/'));
    expect(searches).toHaveLength(6);
    expect(new Set(searches)).toEqual(new Set([`https://leakcheck.io/api/public?check=${HASH}`]));
    expect(calls.join('\n')).not.toMatch(/test@|test%40/i);
  });
});
