import type { Hotspot } from './types.js';

/** The last hours of detections, one entry for each (lat, lon, time, satellite). */
export class HotspotStore {
  private readonly entries = new Map<string, Hotspot>();
  private changes = 0;

  /** Goes up whenever what is stored changes, so that a prepared answer knows it is old. */
  get revision(): number {
    return this.changes;
  }

  get size(): number {
    return this.entries.size;
  }

  values(): IterableIterator<Hotspot> {
    return this.entries.values();
  }

  /** The daily file knows more than the 10 minute one, so it completes the entry and is never undone. */
  add(hotspot: Hotspot): void {
    const key = `${hotspot.lat.toFixed(4)},${hotspot.lon.toFixed(4)},${hotspot.detectedAt},${hotspot.satellite}`;
    const known = this.entries.get(key);
    if (!known) {
      this.entries.set(key, hotspot);
      this.changes++;
      return;
    }
    if (hotspot.biome !== null || hotspot.frp !== null) {
      const biome = hotspot.biome ?? known.biome;
      const frp = hotspot.frp ?? known.frp;
      // The daily file is read again each time it changes, with mostly the same rows.
      if (
        known.municipality === hotspot.municipality &&
        known.biome === biome &&
        known.frp === frp
      ) {
        return;
      }
      known.municipality = hotspot.municipality;
      known.biome = biome;
      known.frp = frp;
      this.changes++;
    }
  }

  prune(before: number): void {
    for (const [key, hotspot] of this.entries) {
      if (hotspot.detectedAt >= before) continue;
      this.entries.delete(key);
      this.changes++;
    }
  }
}
