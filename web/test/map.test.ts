import { describe, expect, it } from "vitest"

import { distanceKm } from "@/lib/geo"
import { decodeFires, fetchFireMap } from "@/vigia/api"
import { circle, metersPerPixel, zoomForRadius } from "@/vigia/map/geometry"

describe("camera", () => {
  it("fits the radius in the pixels asked for", () => {
    const zoom = zoomForRadius(-20.5, 100, 360)
    expect(metersPerPixel(-20.5, zoom) * 360).toBeCloseTo(100_000, 3)
  })

  it("draws the circle at the asked distance", () => {
    for (const [lon, lat] of circle(-20.55, -48.57, 100, 16))
      expect(distanceKm([-48.57, -20.55], [lon, lat])).toBeCloseTo(100, 0)
  })
})

const columns = {
  data: {
    count: 1,
    base_time: "2026-12-24T23:40:00Z",
    municipalities: [[1100015, "Alta Floresta", "RO"]] as [
      number,
      string,
      string,
    ][],
    satellites: ["NOAA-21"],
    biomes: ["Amazônia"],
    columns: {
      lat: [-12.8],
      lon: [-62.5],
      seconds: [3600],
      satellite: [0],
      municipality: [0],
      biome: [null],
      frp: [2.5],
    },
  },
}

describe("every hot spot in columns", () => {
  it("reads one hot spot per position", () => {
    expect(decodeFires(columns)).toEqual([
      {
        latitude: -12.8,
        longitude: -62.5,
        detected_at: "2026-12-25T00:40:00.000Z",
        satellite: "NOAA-21",
        state: "RO",
        municipality: { ibge_code: 1100015, name: "Alta Floresta" },
        biome: null,
        frp: 2.5,
      },
    ])
  })

  it("never passes a failure for no fire", async () => {
    const answer = (status: number, body = "{}") =>
      fetchFireMap({
        fetcher: () => Promise.resolve(new Response(body, { status })),
      })
    expect((await answer(404)).kind).toBe("missing")
    expect((await answer(429)).kind).toBe("limited")
    expect((await answer(503)).kind).toBe("offline")
    expect((await answer(500)).kind).toBe("offline")
  })
})
