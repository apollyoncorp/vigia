import { createCore } from '../src/core/index.js';
import { LIST_URLS } from '../src/core/leaks/lists.js';
import { LEAKCHECK_URL, type LeakTiming } from '../src/core/leaks/service.js';
import { fixture, NOW, places } from './helpers.js';

/** `test@example.com`, the only address these tests use. */
export const EMAIL = 'test@example.com';
export const HASH = '973dfe463ec85785f5f95af5';
export const NOT_FOUND = '{"success": false, "error": "Not found"}';

export function fakeLeaks(timing: LeakTiming = { intervalMs: 0, maxWaitMs: 1_000 }) {
  const source = {
    /** What LeakCheck answers. */
    body: fixture('leakcheck.json'),
    status: 200,
    down: false,
    xonDown: false,
    hibpDown: false,
    calls: [] as { url: string; init: RequestInit }[],
  };
  const clock = { now: NOW };
  const errors: string[] = [];
  const core = createCore(
    {
      fetch: (url, init) => {
        const [xon, hibp] = LIST_URLS;
        if (url === xon || url === hibp) {
          const down = url === xon ? source.xonDown : source.hibpDown;
          if (down) return Promise.reject(new Error('connect timeout'));
          const name = url === xon ? 'xon-breaches.json' : 'hibp-breaches.json';
          return Promise.resolve(new Response(fixture(name)));
        }
        if (!url.startsWith(LEAKCHECK_URL)) return Promise.reject(new Error('unexpected address'));
        source.calls.push({ url, init });
        if (source.down) return Promise.reject(new Error(`could not reach ${url}`));
        return Promise.resolve(new Response(source.body, { status: source.status }));
      },
      now: () => clock.now,
      userAgent: 'vigia-test',
      onError: (message) => errors.push(message),
      leakTiming: timing,
    },
    places,
  );
  return { core, source, clock, errors };
}
