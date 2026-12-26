/** Distances, directions and the city list. Longitude first, as the map draws. */
export type Point = [lon: number, lat: number]
export type Ring = Point[]

export interface City {
  name: string
  state: string
  lon: number
  lat: number
  /** Name without accents, lower case. */
  key: string
}

const RAD = Math.PI / 180

export function distanceKm(a: Point, b: Point): number {
  const s =
    Math.sin(((b[1] - a[1]) * RAD) / 2) ** 2 +
    Math.cos(a[1] * RAD) *
      Math.cos(b[1] * RAD) *
      Math.sin(((b[0] - a[0]) * RAD) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(s))
}

export function bearingDeg(a: Point, b: Point): number {
  const L = (b[0] - a[0]) * RAD
  const y = Math.sin(L) * Math.cos(b[1] * RAD)
  const x =
    Math.cos(a[1] * RAD) * Math.sin(b[1] * RAD) -
    Math.sin(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.cos(L)
  return (Math.atan2(y, x) / RAD + 360) % 360
}

const SIDES = [
  "norte",
  "nordeste",
  "leste",
  "sudeste",
  "sul",
  "sudoeste",
  "oeste",
  "noroeste",
]

export function sideName(degrees: number): string {
  return SIDES[Math.round(degrees / 45) % 8]
}

export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
}

export function toCity([name, state, lon, lat]: [
  string,
  string,
  number,
  number,
]): City {
  return { name, state, lon, lat, key: fold(name) }
}

export const cityLabel = (city: City) => `${city.name}/${city.state}`

/** Accents are optional. Names that start with the text come first. */
export function searchCities(cities: City[], text: string, limit = 7): City[] {
  const [name, state] = fold(text).split("/")
  const query = name.trim()
  if (!query) return []
  const uf = state?.trim().toUpperCase()
  const pool = uf ? cities.filter((c) => c.state.startsWith(uf)) : cities
  const starts = pool
    .filter((c) => c.key.startsWith(query))
    .sort((a, b) => a.key.length - b.key.length)
  const contains = pool.filter(
    (c) => !c.key.startsWith(query) && c.key.includes(query)
  )
  return [...starts, ...contains].slice(0, limit)
}

export function nearestCity(cities: City[], [lon, lat]: Point): City {
  let best = cities[0]
  let bestDistance = Infinity
  for (const city of cities) {
    const d = (city.lon - lon) ** 2 + (city.lat - lat) ** 2
    if (d < bestDistance) {
      best = city
      bestDistance = d
    }
  }
  return best
}

/** Rings stored as integers of 0.01 degree, each pair a delta. */
export function decodeRing(deltas: number[]): Ring {
  let x = 0
  let y = 0
  const ring: Ring = []
  for (let i = 0; i < deltas.length; i += 2) {
    x += deltas[i]
    y += deltas[i + 1]
    ring.push([x / 100, y / 100])
  }
  return ring
}

/**
 * Inside a state outline, or within `toleranceKm` of one (the coast is
 * simplified). Outside this there is no data, so nothing may be counted.
 */
export function inBrazil(
  rings: Ring[],
  point: Point,
  toleranceKm = 10
): boolean {
  const [x, y] = point
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
        inside = !inside
    }
  }
  return (
    inside ||
    rings.some((ring) => ring.some((p) => distanceKm(p, point) <= toleranceKm))
  )
}
