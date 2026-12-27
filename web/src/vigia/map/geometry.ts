/** Screen and map math. Web Mercator, 512 px tiles, as MapLibre draws. */
import type { Ring } from "@/lib/geo"

const EQUATOR_M = 40_075_016.686
const RAD = Math.PI / 180

export const metersPerPixel = (lat: number, zoom: number) =>
  (EQUATOR_M * Math.cos(lat * RAD)) / (512 * 2 ** zoom)

/** Zoom at which `radiusKm` around `lat` measures `pixels` on screen. */
export const zoomForRadius = (lat: number, radiusKm: number, pixels: number) =>
  Math.log2(metersPerPixel(lat, 0) / ((radiusKm * 1000) / pixels))

/** World square from 0 to 1, origin at the north west. */
export const mercatorX = (lon: number) => (lon + 180) / 360
export const mercatorY = (lat: number) =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI)

const longitude = (x: number) => x * 360 - 180
const latitude = (y: number) =>
  Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD

/** The search circle, drawn round on the map as the ring is on screen. */
export function circle(
  lat: number,
  lon: number,
  radiusKm: number,
  steps = 512
): Ring {
  const r = (radiusKm * 1000) / (EQUATOR_M * Math.cos(lat * RAD))
  const x = mercatorX(lon)
  const y = mercatorY(lat)
  const ring: Ring = []
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * 2 * Math.PI
    ring.push([longitude(x + r * Math.cos(a)), latitude(y + r * Math.sin(a))])
  }
  ring.push(ring[0])
  return ring
}
