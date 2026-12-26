import { describe, expect, it } from "vitest"

import {
  bearingDeg,
  decodeRing,
  distanceKm,
  inBrazil,
  searchCities,
  sideName,
  toCity,
  type Ring,
} from "@/lib/geo"

const cities = [
  toCity(["Barretos", "SP", -48.57, -20.55]),
  toCity(["São Paulo", "SP", -46.63, -23.55]),
  toCity(["São Paulo das Missões", "RS", -54.94, -28.02]),
]

describe("city search", () => {
  it("accepts text with and without accents", () => {
    expect(searchCities(cities, "sao paulo")[0].name).toBe("São Paulo")
    expect(searchCities(cities, "São Paulo")[0].name).toBe("São Paulo")
  })
  it("narrows by state", () => {
    expect(searchCities(cities, "sao paulo/rs")).toHaveLength(1)
  })
  it("returns nothing for an empty or unknown text", () => {
    expect(searchCities(cities, "  ")).toEqual([])
    expect(searchCities(cities, "xyz")).toEqual([])
  })
})

describe("geometry", () => {
  it("measures distance and direction", () => {
    expect(distanceKm([-48.57, -20.55], [-48.57, -21.55])).toBeCloseTo(111.2, 0)
    expect(sideName(bearingDeg([0, 0], [1, 0]))).toBe("leste")
  })
  it("reads delta rings", () => {
    expect(decodeRing([100, 200, 1, -1])).toEqual([
      [1, 2],
      [1.01, 1.99],
    ])
  })
  it("knows what is abroad", () => {
    const square: Ring = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
    expect(inBrazil([square], [0.5, 0.5])).toBe(true)
    expect(inBrazil([square], [1.02, 1])).toBe(true)
    expect(inBrazil([square], [3, 3])).toBe(false)
  })
})
