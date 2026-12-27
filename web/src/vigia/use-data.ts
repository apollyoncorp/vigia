import { useEffect, useState } from "react"

import {
  endpoints,
  fetchFeed,
  fetchFireMap,
  fetchListed,
  type Feed,
  type Fire,
  type Quake,
  type Warning,
} from "@/vigia/api"

export interface Nearby {
  fires: Feed<Fire>
  quakes: Feed<Quake>
  warnings: Feed<Warning>
}

/** Fire is asked well past the radius, so the map also shows what is outside. */
const MAX_PAGES = 10
const REFRESH_MS = 5 * 60_000

/** Counts up so that a page left open, or returned to, asks again. */
function useRefresh() {
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    const again = () => {
      if (!document.hidden) setTurn((t) => t + 1)
    }
    const timer = window.setInterval(again, REFRESH_MS)
    document.addEventListener("visibilitychange", again)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", again)
    }
  }, [])
  return turn
}

export function useNearby(lat: number, lon: number, radius: number) {
  const key = `${lat},${lon},${radius}`
  const [state, setState] = useState<{ key: string; data: Nearby }>()
  const turn = useRefresh()

  useEffect(() => {
    const abort = new AbortController()
    const { signal } = abort
    const point = { lat, lon }
    Promise.all([
      fetchFeed<Fire>(
        "/v1/fires",
        { ...point, radius_km: Math.min(500, radius * 3) },
        {
          signal,
          more: (items) =>
            items.length < MAX_PAGES * 1000 &&
            (items.at(-1)?.distance_km ?? 0) <= radius,
        }
      ),
      fetchListed<Quake>(
        "/v1/earthquakes",
        { ...point, radius_km: radius },
        { signal, more: (items) => items.length < MAX_PAGES * 1000 }
      ),
      fetchListed<Warning>(
        "/v1/warnings",
        { ...point, radius_km: radius },
        { signal }
      ),
    ]).then(
      ([fires, quakes, warnings]) =>
        setState({ key, data: { fires, quakes, warnings } }),
      () => {}
    )
    return () => abort.abort()
  }, [key, lat, lon, radius, turn])

  return state?.key === key ? state.data : undefined
}

/** The whole country, for the map: it can be dragged anywhere. */
export function useCountry() {
  const [data, setData] = useState<Partial<Nearby>>({})
  const turn = useRefresh()

  useEffect(() => {
    const abort = new AbortController()
    const { signal } = abort
    const keep = (part: Partial<Nearby>) =>
      setData((before) => ({ ...before, ...part }))
    void fetchFireMap({ signal }).then(
      (fires) => keep({ fires }),
      () => {}
    )
    void fetchListed<Quake>(
      "/v1/earthquakes",
      {},
      { signal, more: (items) => items.length < MAX_PAGES * 1000 }
    ).then(
      (quakes) => keep({ quakes }),
      () => {}
    )
    void fetchListed<Warning>("/v1/warnings", {}, { signal }).then(
      (warnings) => keep({ warnings }),
      () => {}
    )
    return () => abort.abort()
  }, [turn])

  return data
}

/** The age of each source, for the sources page. */
export function useSources() {
  const [data, setData] = useState<{
    inpe: Feed<never>
    inmet: Feed<never>
    usp: Feed<never>
  }>()

  useEffect(() => {
    const abort = new AbortController()
    const { signal } = abort
    const none = { signal }
    Promise.all([
      fetchFeed<never>("/v1/fires", { uf: "AC", since: "1h" }, none),
      fetchListed<never>("/v1/warnings", {}, none),
      fetchListed<never>("/v1/earthquakes", {}, none),
    ]).then(
      ([inpe, inmet, usp]) => setData({ inpe, inmet, usp }),
      () => {}
    )
    return () => abort.abort()
  }, [])

  return data
}

export function useEndpoints() {
  const [paths, setPaths] = useState<string[]>()

  useEffect(() => {
    let live = true
    void endpoints().then((list) => {
      if (live) setPaths(list)
    })
    return () => {
      live = false
    }
  }, [])

  return paths
}
