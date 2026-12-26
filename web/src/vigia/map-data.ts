import { useEffect, useMemo, useState } from "react"

import { decodeRing, toCity, type City, type Ring } from "@/lib/geo"

export interface Shape {
  rings: Ring[]
  box: [number, number, number, number]
}

function shape(deltas: number[]): Shape {
  const ring = decodeRing(deltas)
  const box: Shape["box"] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of ring) {
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x)
    box[3] = Math.max(box[3], y)
  }
  return { rings: [ring], box }
}

async function load<T>(path: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}map/${path}`)
  if (!response.ok) throw new Error(path)
  return (await response.json()) as T
}

/** City list and state outlines. `failed` when the files did not come. */
export function useMapBase() {
  const [base, setBase] = useState<{
    cities: City[]
    states: Record<string, Shape[]>
  }>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    Promise.all([
      load<Parameters<typeof toCity>[0][]>("cities.json"),
      load<Record<string, number[][]>>("states.json"),
    ]).then(
      ([cities, states]) =>
        setBase({
          cities: cities.map(toCity),
          states: Object.fromEntries(
            Object.entries(states).map(([uf, rings]) => [uf, rings.map(shape)])
          ),
        }),
      () => setFailed(true)
    )
  }, [])

  return { base, failed }
}

export type Box = Shape["box"]

export const overlaps = (a: Box, b: Box) =>
  a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]

const cache = new Map<string, Promise<Shape[]>>()

/** Municipal borders of the states on screen. */
export function useMesh(
  states: Record<string, Shape[]> | undefined,
  view: Box | undefined
) {
  const needed = useMemo(
    () =>
      states && view
        ? Object.keys(states)
            .filter((uf) => states[uf].some((s) => overlaps(s.box, view)))
            .sort()
            .join()
        : "",
    [states, view]
  )
  const [loaded, setLoaded] = useState<Shape[]>([])

  useEffect(() => {
    let live = true
    const list = needed ? needed.split(",") : []
    Promise.all(
      list.map((uf) => {
        let pending = cache.get(uf)
        if (!pending) {
          pending = load<number[][]>(`mesh/${uf}.json`).then(
            (r) => r.map(shape),
            (error: unknown) => {
              // A failed download is asked again, not remembered.
              cache.delete(uf)
              throw error
            }
          )
          cache.set(uf, pending)
        }
        return pending
      })
    ).then(
      (result) => {
        if (live) setLoaded(result.flat())
      },
      () => {}
    )
    return () => {
      live = false
    }
  }, [needed])

  return loaded
}
