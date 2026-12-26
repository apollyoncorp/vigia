// Loaded before the server in leaks-output.test.ts: recorded answers instead of the internet,
// and every outgoing address written to a file for the test to read.
import { appendFileSync, readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
let searches = 0;

globalThis.fetch = (url) => {
  appendFileSync(process.env.OUTGOING_FILE, `${url}\n`);
  if (url.startsWith('https://api.xposedornot.com/')) {
    return Promise.resolve(new Response(read('xon-breaches.json')));
  }
  if (url.startsWith('https://haveibeenpwned.com/')) {
    return Promise.resolve(new Response(read('hibp-breaches.json')));
  }
  if (!url.startsWith('https://leakcheck.io/')) {
    return Promise.resolve(new Response('', { status: 404 }));
  }
  searches += 1;
  // Every way it can fail, with errors and bodies that repeat what was asked.
  if (searches === 2) return Promise.reject(new Error(`could not reach ${url}`));
  if (searches === 3) return Promise.resolve(new Response(url, { status: 500 }));
  if (searches === 4) return Promise.resolve(new Response(`<html>${url}</html>`));
  return Promise.resolve(new Response(read('leakcheck.json')));
};
