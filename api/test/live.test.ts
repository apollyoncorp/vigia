import { describe, expect, it } from 'vitest';
import { createCore } from '../src/core/index.js';
import { places } from './helpers.js';

/** Talks to the real INPE server. Run with VIGIA_LIVE=1. */
describe.runIf(process.env['VIGIA_LIVE'] === '1')('INPE, live', () => {
  it('reads the daily files', { timeout: 300_000 }, async () => {
    const errors: string[] = [];
    const core = createCore(
      {
        fetch,
        now: Date.now,
        userAgent: 'vigia-test (+https://github.com/apollyoncorp/vigia)',
        onError: (message) => errors.push(message),
      },
      places,
    );
    await core.collector.collect('daily');
    expect(errors).toEqual([]);
    expect(core.fires.status().meta.sources[0]?.status).not.toBe('unavailable');
  });
});

describe.runIf(process.env['VIGIA_LIVE'] === '1')('USP and INMET, live', () => {
  it('reads the catalog and the warnings', { timeout: 120_000 }, async () => {
    const errors: string[] = [];
    const core = createCore(
      {
        fetch,
        now: Date.now,
        userAgent: 'vigia-test (+https://github.com/apollyoncorp/vigia)',
        onError: (message) => errors.push(message),
      },
      places,
    );
    await Promise.all([core.usp.collect(), core.inmet.collect()]);
    expect(errors).toEqual([]);
    expect(core.quakes.source().status).not.toBe('unavailable');
    expect(core.warnings.source().status).not.toBe('unavailable');
  });
});
