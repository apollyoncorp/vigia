// Turns the IBGE mesh that the API carries into what the map draws:
//   public/map/cities.json   [name, state, lon, lat] of every municipal seat
//   public/map/states.json   { UF: rings } state outlines, cut from the mesh
//   public/map/mesh/UF.json  municipal borders, loaded only for the states on screen
// The seat coordinates come from data/seats.json (IBGE localities of 2010, and
// 2022 for newer municipalities, see extract-seats.mjs). One without a seat
// stops the build.
// Rings are integers of 0.01 degree, each pair a delta from the one before.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { gunzipSync } from "node:zlib"

const source = new URL("../../api/data/municipalities.json.gz", import.meta.url)
const out = new URL("../public/map/", import.meta.url)
const seats = JSON.parse(
  readFileSync(new URL("../data/seats.json", import.meta.url))
)
const { municipalities } = JSON.parse(gunzipSync(readFileSync(source)))

/** Source rings are deltas of 1e-4 degrees. */
function decode(deltas) {
  const points = []
  let x = 0
  let y = 0
  for (let i = 0; i < deltas.length; i += 2) {
    x += deltas[i]
    y += deltas[i + 1]
    const point = [Math.round(x / 100), Math.round(y / 100)]
    const last = points.at(-1)
    if (!last || last[0] !== point[0] || last[1] !== point[1])
      points.push(point)
  }
  return points
}

function encode(points) {
  const deltas = []
  let x = 0
  let y = 0
  for (const [a, b] of points) {
    deltas.push(a - x, b - y)
    x = a
    y = b
  }
  return deltas
}

/** A border shared by two municipalities of the state is inside it: drop it. */
function outline(rings) {
  const edges = new Map()
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i].join()
      const b = ring[(i + 1) % ring.length].join()
      if (a === b) continue
      const key = a < b ? `${a};${b}` : `${b};${a}`
      edges.set(key, (edges.get(key) ?? 0) + 1)
    }
  }
  const next = new Map()
  const link = (a, b) => next.set(a, [...(next.get(a) ?? []), b])
  for (const [key, count] of edges) {
    // Parity, not "once": rings are closed, so every corner keeps an even number
    // of edges and each walk below ends where it began.
    if (count % 2 === 0) continue
    const [a, b] = key.split(";")
    link(a, b)
    link(b, a)
  }
  const unlink = (a, b) => {
    const list = next.get(a)
    list.splice(list.indexOf(b), 1)
    if (!list.length) next.delete(a)
  }
  const result = []
  while (next.size) {
    let at = next.keys().next().value
    const path = [at]
    while (next.has(at)) {
      const to = next.get(at)[0]
      unlink(at, to)
      unlink(to, at)
      path.push(to)
      at = to
    }
    // Leftovers of the simplification are slivers, not borders.
    if (path.length > 7) result.push(path.map((p) => p.split(",").map(Number)))
  }
  return result
}

const without = municipalities.filter(([code]) => !seats[code])
if (without.length)
  throw new Error(
    `no seat for: ${without.map(([code, name, uf]) => `${code} ${name}/${uf}`).join(", ")}`
  )

const cities = []
const states = {}
for (const [code, name, state, raw] of municipalities) {
  const rings = raw.map(decode).filter((r) => r.length >= 3)
  cities.push([name, state, ...seats[code]])
  ;(states[state] ??= []).push(...rings)
}

mkdirSync(new URL("mesh/", out), { recursive: true })
const outlines = {}
for (const [state, rings] of Object.entries(states)) {
  writeFileSync(
    new URL(`mesh/${state}.json`, out),
    JSON.stringify(rings.map(encode))
  )
  outlines[state] = outline(rings).map(encode)
}
writeFileSync(new URL("cities.json", out), JSON.stringify(cities))
writeFileSync(new URL("states.json", out), JSON.stringify(outlines))
console.log(
  `map: ${cities.length} cities, ${Object.keys(states).length} states`
)
