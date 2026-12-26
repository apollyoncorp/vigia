import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

/** Coordinates are stored as integers of 1e-4 degrees, each pair a delta from the one before. */
export const SCALE = 10_000;
const CELL = SCALE / 4; // 0.25 degree grid
const KM_PER_UNIT = 111.195 / SCALE;

export interface MeshFile {
  source: string;
  quality: string;
  /** [IBGE code, name, state abbreviation, rings] */
  municipalities: [number, string, string, number[][]][];
}

export interface Municipality {
  code: number;
  name: string;
  state: string;
}

interface Shape {
  info: Municipality;
  rings: Int32Array[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export class Municipalities {
  private readonly byCode = new Map<number, Shape>();
  private readonly grid = new Map<number, Shape[]>();

  constructor(
    mesh: MeshFile,
    /** A point outside every polygon still counts if it is this close to a border. */
    private readonly toleranceKm = 1,
  ) {
    for (const [code, name, state, rawRings] of mesh.municipalities) {
      const shape: Shape = {
        info: Object.freeze({ code, name, state }),
        rings: rawRings.map(decode),
        minX: Infinity,
        minY: Infinity,
        maxX: -Infinity,
        maxY: -Infinity,
      };
      for (const ring of shape.rings) {
        for (let i = 0; i < ring.length; i += 2) {
          shape.minX = Math.min(shape.minX, ring[i] as number);
          shape.maxX = Math.max(shape.maxX, ring[i] as number);
          shape.minY = Math.min(shape.minY, ring[i + 1] as number);
          shape.maxY = Math.max(shape.maxY, ring[i + 1] as number);
        }
      }
      this.byCode.set(code, shape);
      this.index(shape);
    }
  }

  static fromFile(path: URL, toleranceKm?: number): Municipalities {
    const mesh = JSON.parse(gunzipSync(readFileSync(path)).toString('utf8')) as MeshFile;
    return new Municipalities(mesh, toleranceKm);
  }

  get(code: number): Municipality | undefined {
    return this.byCode.get(code)?.info;
  }

  /** The municipality that holds the point, or undefined when the point is outside Brazil. */
  locate(lat: number, lon: number): Municipality | undefined {
    const x = lon * SCALE;
    const y = lat * SCALE;
    const cell = this.grid.get(cellKey(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (!cell) return undefined;
    for (const shape of cell) {
      if (x < shape.minX || x > shape.maxX || y < shape.minY || y > shape.maxY) continue;
      if (contains(shape.rings, x, y)) return shape.info;
    }
    if (this.toleranceKm <= 0) return undefined;
    let best: Shape | undefined;
    let bestKm = this.toleranceKm;
    const shrink = Math.cos((lat * Math.PI) / 180);
    for (const shape of cell) {
      const km = edgeDistance(shape.rings, x, y, shrink) * KM_PER_UNIT;
      if (km <= bestKm) {
        best = shape;
        bestKm = km;
      }
    }
    return best?.info;
  }

  private index(shape: Shape): void {
    // One cell of margin, so that the tolerance search also finds neighbours.
    for (
      let cx = Math.floor(shape.minX / CELL) - 1;
      cx <= Math.floor(shape.maxX / CELL) + 1;
      cx++
    ) {
      for (
        let cy = Math.floor(shape.minY / CELL) - 1;
        cy <= Math.floor(shape.maxY / CELL) + 1;
        cy++
      ) {
        const key = cellKey(cx, cy);
        const list = this.grid.get(key);
        if (list) list.push(shape);
        else this.grid.set(key, [shape]);
      }
    }
  }
}

function cellKey(cx: number, cy: number): number {
  return (cx + 10_000) * 100_000 + (cy + 10_000);
}

function decode(deltas: number[]): Int32Array {
  const out = new Int32Array(deltas.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i < deltas.length; i += 2) {
    x += deltas[i] as number;
    y += deltas[i + 1] as number;
    out[i] = x;
    out[i + 1] = y;
  }
  return out;
}

/** Even-odd rule over every ring, so holes and islands work without telling them apart. */
function contains(rings: Int32Array[], x: number, y: number): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const xi = ring[i] as number;
      const yi = ring[i + 1] as number;
      const xj = ring[j] as number;
      const yj = ring[j + 1] as number;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

function edgeDistance(rings: Int32Array[], x: number, y: number, shrink: number): number {
  let best = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const ax = ((ring[j] as number) - x) * shrink;
      const ay = (ring[j + 1] as number) - y;
      const dx = ((ring[i] as number) - x) * shrink - ax;
      const dy = (ring[i + 1] as number) - y - ay;
      const length = dx * dx + dy * dy;
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    }
  }
  return best;
}
