import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"
import { gunzipSync } from "node:zlib"
import { beforeAll, describe, expect, it } from "vitest"

import { distanceKm, type Point } from "@/lib/geo"

const root = path.resolve(import.meta.dirname, "..")
const read = (file: string) => readFileSync(path.join(root, file))

type Municipality = [number, string, string, number[][]]
let municipalities: Municipality[]
let cities: [string, string, number, number][]

beforeAll(() => {
  execFileSync("node", ["scripts/build-map.mjs"], { cwd: root })
  cities = JSON.parse(read("public/map/cities.json").toString())
  municipalities = JSON.parse(
    gunzipSync(read("../api/data/municipalities.json.gz")).toString()
  ).municipalities
})

/** Source rings are deltas of 1e-4 degrees. */
function inside([lon, lat]: Point, deltas: number[]) {
  let [x, y] = [0, 0]
  const ring: Point[] = []
  for (let i = 0; i < deltas.length; i += 2)
    ring.push([(x += deltas[i]) / 1e4, (y += deltas[i + 1]) / 1e4])
  let odd = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    )
      odd = !odd
  }
  return odd
}

describe("city coordinates", () => {
  // The towns, not the middle of the territory.
  const known: [string, string, Point][] = [
    ["Altamira", "PA", [-52.206, -3.204]],
    ["Lábrea", "AM", [-64.798, -7.259]],
    ["Corumbá", "MS", [-57.653, -19.009]],
    ["Barcelos", "AM", [-62.924, -0.975]],
    ["São Félix do Xingu", "PA", [-51.995, -6.645]],
    ["Porto Velho", "RO", [-63.904, -8.762]],
    ["Rio Branco", "AC", [-67.81, -9.975]],
    ["Manaus", "AM", [-60.022, -3.119]],
    ["São Paulo", "SP", [-46.633, -23.55]],
    ["Barretos", "SP", [-48.568, -20.557]],
  ]
  it.each(known)("%s/%s is at its seat", (name, state, seat) => {
    const city = cities.find((c) => c[0] === name && c[1] === state)!
    expect(distanceKm([city[2], city[3]], seat)).toBeLessThan(5)
  })

  // The exceptions to the IBGE file, from Wikidata (CC0), P625, 2026-12-26.
  const corrected: [string, string, Point][] = [
    ["Porto Velho", "RO", [-63.904, -8.762]],
    ["São Paulo", "SP", [-46.634, -23.55]],
    ["Itapoá", "SC", [-48.616, -26.117]],
    ["Pontal do Paraná", "PR", [-48.358, -25.577]],
    ["Caldas Brandão", "PB", [-35.326, -7.103]],
    ["Natal", "RN", [-35.209, -5.795]],
    ["Fortaleza", "CE", [-38.528, -3.728]],
    ["Picada Café", "RS", [-51.136, -29.444]],
    ["Rodeio", "SC", [-49.366, -26.923]],
    ["Santa Cruz Cabrália", "BA", [-39.025, -16.278]],
    ["Arroio do Sal", "RS", [-49.889, -29.551]],
    ["Uberaba", "MG", [-47.932, -19.748]],
    ["Porto Belo", "SC", [-48.553, -27.158]],
    ["Pelotas", "RS", [-52.343, -31.772]],
    ["Tamandaré", "PE", [-35.105, -8.76]],
    ["Bonfim", "RR", [-59.833, 3.36]],
  ]
  it.each(corrected)("%s/%s uses the corrected seat", (name, state, seat) => {
    const city = cities.find((c) => c[0] === name && c[1] === state)!
    expect(distanceKm([city[2], city[3]], seat)).toBeLessThan(1)
  })

  // Riverside and seaside towns whose seat falls outside the simplified border
  // of the mesh, all by less than 500 m.
  const atTheEdge = [
    "Tasso Fragoso/MA",
    "Caiçara do Norte/RN",
    "Santana do São Francisco/SE",
    "Conceição da Barra/ES",
    "Ribeira/SP",
    "Garopaba/SC",
    "Porto União/SC",
    "Rio Grande/RS",
    "Pontal do Araguaia/MT",
  ]

  it("puts each seat inside its own municipality", () => {
    const outside = municipalities.flatMap(([, name, state, rings], i) =>
      rings.some((r) => inside([cities[i][2], cities[i][3]], r))
        ? []
        : [`${name}/${state}`]
    )
    expect(outside).toEqual(atTheEdge)
  })
})
