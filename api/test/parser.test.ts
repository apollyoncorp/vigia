import { describe, expect, it } from 'vitest';
import { BadFileError, parseDaily, parseTenMinute } from '../src/core/inpe/parser.js';
import { fixture, NOW, places } from './helpers.js';

describe('10 minute file', () => {
  it('keeps the points in Brazil and names their municipality', () => {
    const parsed = parseTenMinute(fixture('10min.csv'), places, NOW);
    expect(parsed.rejected).toBe(0);
    expect(parsed.hotspots.map((h) => h.municipality.name)).toEqual([
      'Barretos',
      'Colina',
      'Mazagão',
    ]);
    expect(parsed.newest).toBe(Date.parse('2026-09-20T11:40:00Z'));
  });

  it('reads coordinates written without the leading zero', () => {
    const parsed = parseTenMinute(fixture('10min.csv'), places, NOW);
    expect(parsed.hotspots.map((h) => h.lat)).toContain(-0.2666);
  });

  it('drops a bad line, counts it and keeps the rest', () => {
    const text = [
      'lat,lon,satelite,data',
      '-20.5,-48.5,GOES-19,2026-09-20 11:00:00',
      'abc,-48.5,GOES-19,2026-09-20 11:00:00',
      '-20.6,-48.6,GOES-19,2026-09-20 11:00:00',
      '-20.6,-48.6',
      '-20.7,-48.5,GOES-19,2031-01-01 00:00:00',
      '-20.8,-48.5,GOES-19,2026-09-20 11:00:00',
      '-20.9,-48.5,GOES-19,2026-09-20 11:00:00',
    ].join('\n');
    const parsed = parseTenMinute(text, places, NOW);
    expect(parsed).toMatchObject({ rejected: 3 });
    expect(parsed.hotspots).toHaveLength(4);
  });

  it('accepts a file with no detection', () => {
    expect(parseTenMinute('lat,lon,satelite,data\n', places, NOW).hotspots).toEqual([]);
  });

  it('refuses a file that is not what it should be', () => {
    expect(() => parseTenMinute('<html>maintenance</html>', places, NOW)).toThrow(BadFileError);
    expect(() => parseTenMinute('lat,lon,satelite,data\nx\ny\n', places, NOW)).toThrow(
      BadFileError,
    );
  });
});

describe('daily file', () => {
  it('uses the municipality, biome and power that INPE gives', () => {
    const [first, second] = parseDaily(fixture('daily.csv'), places, NOW).hotspots;
    expect(first).toMatchObject({ biome: 'Cerrado', frp: 98.5 });
    expect(first?.municipality).toMatchObject({ code: 3505500, state: 'SP' });
    expect(second?.frp).toBeNull();
  });
});
