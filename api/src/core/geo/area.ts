import { distanceKm } from './distance.js';

/** GeoJSON positions: [longitude, latitude]. */
export type Ring = [number, number][];
export type Area =
  { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };

const rings = (area: Area): Ring[] =>
  area.type === 'Polygon' ? area.coordinates : area.coordinates.flat();

/** Even-odd rule over every ring, so holes work without telling them apart. */
export function insideArea(area: Area, lat: number, lon: number): boolean {
  let inside = false;
  for (const ring of rings(area)) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi)
        inside = !inside;
    }
  }
  return inside;
}

export interface Nearest {
  km: number;
  lat: number;
  lon: number;
}

/** The closest point of the edge of the area, on a flat approximation around the point asked. */
export function nearestEdge(area: Area, lat: number, lon: number): Nearest {
  const shrink = Math.cos((lat * Math.PI) / 180);
  let best = Infinity;
  let bestX = 0;
  let bestY = 0;
  for (const ring of rings(area)) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ax = (ring[j]![0] - lon) * shrink;
      const ay = ring[j]![1] - lat;
      const dx = (ring[i]![0] - lon) * shrink - ax;
      const dy = ring[i]![1] - lat - ay;
      const length = dx * dx + dy * dy;
      const t = length === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length));
      const x = ax + t * dx;
      const y = ay + t * dy;
      const squared = x * x + y * y;
      if (squared < best) {
        best = squared;
        bestX = x;
        bestY = y;
      }
    }
  }
  const point = { lat: lat + bestY, lon: lon + bestX / shrink };
  return { km: distanceKm(lat, lon, point.lat, point.lon), ...point };
}
