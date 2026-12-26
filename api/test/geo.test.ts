import { describe, expect, it } from 'vitest';
import { bearingDeg, distanceKm, sideOf } from '../src/core/geo/distance.js';
import { Municipalities } from '../src/core/geo/municipalities.js';
import { places } from './helpers.js';

describe('distance and direction', () => {
  it('measures one degree of latitude', () => {
    expect(distanceKm(0, 0, 1, 0)).toBeCloseTo(111.195, 2);
  });

  it('measures Sao Paulo to Rio de Janeiro', () => {
    expect(distanceKm(-23.5505, -46.6333, -22.9068, -43.1729)).toBeCloseTo(361, 0);
  });

  it.each([
    [1, 0, 0, 'north'],
    [0, 1, 90, 'east'],
    [-1, 0, 180, 'south'],
    [0, -1, 270, 'west'],
  ])('points from (0, 0) to (%d, %d)', (lat, lon, bearing, side) => {
    expect(bearingDeg(0, 0, lat, lon)).toBe(bearing);
    expect(sideOf(bearing)).toBe(side);
  });

  it('rounds to the nearest of eight sides', () => {
    expect([22, 23, 337, 338, 359].map(sideOf)).toEqual([
      'north',
      'northeast',
      'northwest',
      'north',
      'north',
    ]);
  });
});

describe('point in municipality', () => {
  it.each([
    [-20.5572, -48.5678, 'Barretos', 'SP'],
    [-23.5505, -46.6333, 'São Paulo', 'SP'],
    [-15.7939, -47.8828, 'Brasília', 'DF'],
    [-3.119, -60.0217, 'Manaus', 'AM'],
  ])('finds %d, %d', (lat, lon, name, state) => {
    expect(places.locate(lat, lon)).toMatchObject({ name, state });
  });

  it('says nothing outside Brazil', () => {
    expect(places.locate(-34.6037, -58.3816)).toBeUndefined(); // Buenos Aires
    expect(places.locate(-30, -40)).toBeUndefined(); // ocean
  });

  it('handles holes and the tolerance around a border', () => {
    const square = (a: number, b: number) => {
      const deltas = [a, a, b - a, 0, 0, b - a, a - b, 0, 0, a - b];
      return deltas;
    };
    const mesh = new Municipalities(
      {
        source: 'test',
        quality: 'test',
        municipalities: [
          [1, 'Ring', 'SP', [square(0, 10_000), square(3_000, 7_000)]],
          [2, 'Hole', 'SP', [square(3_000, 7_000)]],
        ],
      },
      1,
    );
    expect(mesh.locate(0.1, 0.1)?.name).toBe('Ring');
    expect(mesh.locate(0.5, 0.5)?.name).toBe('Hole');
    expect(mesh.locate(0.5, 1.005)?.name).toBe('Ring'); // 0.56 km out
    expect(mesh.locate(0.5, 1.02)).toBeUndefined(); // 2.2 km out
  });
});
