/** The Vigia HTTP API. The shapes follow api/src/http/schemas.ts. */
export const API_URL = import.meta.env.VITE_API_URL ?? ""

export interface Source {
  id: string
  name: string
  url: string
  fetched_at: string | null
  data_as_of: string | null
  age_seconds: number | null
  status: "ok" | "partial" | "stale" | "unavailable"
  warning?: string
}

export interface Located {
  latitude: number
  longitude: number
  distance_km?: number
  bearing_deg?: number
}

export interface Fire extends Located {
  detected_at: string
  satellite: string
  state: string
  municipality: { ibge_code: number; name: string }
  biome: string | null
  frp: number | null
}

export interface Quake extends Located {
  id: string
  occurred_at: string
  magnitude: number | null
  depth_km: number | null
  place: string
}

export interface Warning {
  id: number
  event: string
  severity: string
  level: "potential_danger" | "danger" | "great_danger" | null
  starts_at: string
  ends_at: string
  in_force: boolean
  hail: boolean
  risks: string[]
  instructions: string[]
  area:
    | { type: "Polygon"; coordinates: number[][][] }
    | { type: "MultiPolygon"; coordinates: number[][][][] }
  distance_km?: number
}

/**
 * What is known about one kind of data. Only "data" may be counted: every other
 * state means "we cannot know", never zero.
 */
export type Feed<T> =
  | { kind: "data"; items: T[]; total: number; source: Source }
  | { kind: "unavailable"; source?: Source }
  /** This server does not collect this kind of data. */
  | { kind: "missing" }
  | { kind: "limited" }
  | { kind: "offline" }
  /** The point is outside the area the API covers. */
  | { kind: "outside" }

interface Page<T> {
  data: T[]
  pagination: { total: number; limit: number; offset: number }
  meta: { sources: Source[] }
}

const PAGE = 1000

let paths: Promise<string[]> | undefined

/** The paths this server answers, from its own OpenAPI document. */
export function endpoints(fetcher: typeof fetch = fetch): Promise<string[]> {
  paths ??= fetcher(`${API_URL}/openapi.json`)
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status))
      const body = (await response.json()) as {
        paths: Record<string, unknown>
      }
      return Object.keys(body.paths)
    })
    .catch(() => {
      // Ask again next time.
      paths = undefined
      return []
    })
  return paths
}

/** Like fetchFeed, but says "missing" without asking for what is not there. */
export async function fetchListed<T>(
  path: string,
  ...rest: Parameters<typeof fetchFeed<T>> extends [string, ...infer R]
    ? R
    : never
): Promise<Feed<T>> {
  const list = await endpoints()
  if (list.length && !list.includes(path)) return { kind: "missing" }
  return fetchFeed<T>(path, ...rest)
}

export async function fetchFeed<T>(
  path: string,
  query: Record<string, string | number>,
  options: {
    signal?: AbortSignal
    /** Ask for the next page while this says so. */
    more?: (items: T[]) => boolean
    fetcher?: typeof fetch
  } = {}
): Promise<Feed<T>> {
  const { signal, more = () => false, fetcher = fetch } = options
  const items: T[] = []
  try {
    for (;;) {
      const params = new URLSearchParams({
        ...Object.fromEntries(
          Object.entries(query).map(([k, v]) => [k, String(v)])
        ),
        limit: String(PAGE),
        offset: String(items.length),
      })
      const response = await fetcher(`${API_URL}${path}?${params}`, { signal })
      if (response.status === 404) return { kind: "missing" }
      if (response.status === 429) return { kind: "limited" }
      if (response.status === 503) {
        const body = (await response.json().catch(() => null)) as {
          meta?: { sources?: Source[] }
        } | null
        // A 503 from a proxy is not the source saying it has nothing.
        if (!body?.meta?.sources) return { kind: "offline" }
        return { kind: "unavailable", source: body.meta.sources[0] }
      }
      if (!response.ok) return { kind: "offline" }
      const body = (await response.json()) as Page<T>
      const source = body.meta.sources[0]
      if (source.status === "unavailable")
        return { kind: "unavailable", source }
      items.push(...body.data)
      const total = body.pagination.total
      if (items.length >= total || body.data.length === 0 || !more(items))
        return { kind: "data", items, total, source }
    }
  } catch (error) {
    if (signal?.aborted) throw error
    return { kind: "offline" }
  }
}
