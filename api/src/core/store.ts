import type { Hotspot } from './types.js';

/** The last hours of detections, one entry for each (lat, lon, time, satellite). */
export class HotspotStore {
  private readonly entries = new Map<string, Hotspot>();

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
      return;
    }
    if (hotspot.biome !== null || hotspot.frp !== null) {
      known.municipality = hotspot.municipality;
      known.biome = hotspot.biome ?? known.biome;
      known.frp = hotspot.frp ?? known.frp;
    }
  }

  prune(before: number): void {
    for (const [key, hotspot] of this.entries) {
      if (hotspot.detectedAt < before) this.entries.delete(key);
    }
  }
}
