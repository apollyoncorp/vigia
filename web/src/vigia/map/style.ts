/**
 * The map in the colors of Vigia. From far away only borders and city names;
 * rivers, roads, streets and districts come in as the person gets closer.
 */
import type * as GeoJSON from "geojson"
import type { ExpressionSpecification, StyleSpecification } from "maplibre-gl"

import latin from "@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url"

export const BASE_URL = "https://tiles.openfreemap.org/planet"

const FONT = ["Geist"]

export interface Colors {
  background: string
  land: string
  water: string
  warning: string
  warningChosen: string
  line: string
  lineStrong: string
  text: string
  softText: string
  quake: string
  weather: string
  fire: string
}

/** A flat color between two, so that shapes drawn over each other never add up. */
function mix(base: string, over: string, amount: number) {
  const [a, b] = [base, over].map((c) => c.match(/[\d.]+/g)!.map(Number))
  return `rgb(${[0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * amount)).join(", ")})`
}

/** The value of each token in the current theme, as MapLibre reads it. */
export function tokenColors(): Colors {
  const probe = document.createElement("span")
  document.body.append(probe)
  const read = (token: string) => {
    probe.style.color = `var(--${token})`
    return getComputedStyle(probe).color
  }
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches
  const background = read("background")
  const land = read("land")
  const weather = read("weather")
  const colors = {
    background,
    land,
    // Water is always darker than the land, in the grays of the theme.
    water: dark ? background : mix(land, read("foreground"), 0.13),
    warning: mix(land, weather, 0.035),
    warningChosen: mix(land, weather, 0.1),
    line: read("line"),
    lineStrong: read("line-strong"),
    text: read("foreground"),
    softText: read("soft"),
    quake: read("quake"),
    weather,
    fire: read("fire"),
  }
  probe.remove()
  return colors
}

export const EMPTY: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [],
}

const geojson = () => ({ type: "geojson" as const, data: EMPTY })

/** Fades a layer in between two zoom levels. */
const from = (
  zoom: number
): ["interpolate", ["linear"], ["zoom"], ...number[]] => [
  "interpolate",
  ["linear"],
  ["zoom"],
  zoom,
  0,
  zoom + 0.6,
  1,
]

const width = (
  ...stops: number[]
): ["interpolate", ["exponential", number], ["zoom"], ...number[]] => [
  "interpolate",
  ["exponential", 1.5],
  ["zoom"],
  ...stops,
]

export function mapStyle(c: Colors): StyleSpecification {
  const label = {
    "text-color": c.softText,
    "text-halo-color": c.land,
    "text-halo-width": 1.5,
  }
  const road = (
    id: string,
    classes: string[],
    minzoom: number,
    stops: number[],
    strength: number
  ): StyleSpecification["layers"][number] => ({
    id,
    type: "line",
    source: "base",
    "source-layer": "transportation",
    minzoom,
    filter: ["match", ["get", "class"], classes, true, false],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": c.lineStrong,
      "line-width": width(...stops),
      "line-opacity": [
        "interpolate",
        ["linear"],
        ["zoom"],
        minzoom,
        0,
        minzoom + 0.6,
        strength,
      ],
    },
  })
  const name: ExpressionSpecification = [
    "coalesce",
    ["get", "name:pt"],
    ["get", "name"],
  ]

  return {
    version: 8,
    // Text is drawn in the browser from our own copy of Geist.
    "font-faces": { Geist: [{ url: latin }] },
    sources: {
      base: { type: "vector", url: BASE_URL },
      states: geojson(),
      mesh: geojson(),
      warnings: geojson(),
      cities: geojson(),
      reserved: geojson(),
      quakes: geojson(),
      outside: geojson(),
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": c.background },
      },
      {
        id: "land",
        type: "fill",
        source: "states",
        paint: { "fill-color": c.land },
      },
      {
        id: "warning-fill",
        type: "fill",
        source: "warnings",
        maxzoom: 10.5,
        layout: { "fill-sort-key": ["case", ["get", "selected"], 1, 0] },
        // One flat tone however many warnings cover a place. It fades into the
        // land on the way in, and is gone at street level.
        paint: {
          "fill-color": [
            "interpolate",
            ["linear"],
            ["zoom"],
            8,
            ["case", ["get", "selected"], c.warningChosen, c.warning],
            10.5,
            c.land,
          ],
          "fill-antialias": false,
        },
      },
      {
        id: "water",
        type: "fill",
        source: "base",
        "source-layer": "water",
        minzoom: 8.6,
        paint: { "fill-color": c.water, "fill-opacity": from(8.6) },
      },
      {
        id: "river",
        type: "line",
        source: "base",
        "source-layer": "waterway",
        minzoom: 8.6,
        filter: ["==", ["get", "class"], "river"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": c.water,
          "line-width": width(9, 1, 13, 2.5, 17, 8),
          "line-opacity": from(8.6),
        },
      },
      {
        id: "stream",
        type: "line",
        source: "base",
        "source-layer": "waterway",
        minzoom: 12,
        filter: ["!=", ["get", "class"], "river"],
        paint: {
          "line-color": c.water,
          "line-width": width(12, 0.6, 17, 3),
          "line-opacity": from(12),
        },
      },
      road(
        "road-main",
        ["motorway", "trunk", "primary"],
        8.8,
        [9, 0.8, 13, 2.5, 17, 12],
        0.75
      ),
      road(
        "road-mid",
        ["secondary", "tertiary"],
        10.2,
        [10, 0.5, 13, 1.8, 17, 10],
        0.65
      ),
      road("road-street", ["minor"], 12.4, [12, 0.5, 14, 1.2, 17, 8], 0.55),
      road(
        "road-small",
        ["service", "track", "path"],
        14,
        [14, 0.5, 17, 3],
        0.45
      ),
      {
        id: "mesh-line",
        type: "line",
        source: "mesh",
        minzoom: 6.2,
        maxzoom: 13,
        paint: {
          "line-color": c.line,
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 11, 1, 13, 0],
        },
      },
      {
        id: "state-line",
        type: "line",
        source: "states",
        maxzoom: 13,
        paint: {
          "line-color": c.lineStrong,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 0.7, 8, 1.4],
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 11, 1, 13, 0],
        },
      },
      {
        id: "warning-line",
        type: "line",
        source: "warnings",
        paint: {
          "line-color": c.weather,
          "line-width": ["case", ["get", "selected"], 2.4, 1.2],
        },
      },
      {
        id: "water-name",
        type: "symbol",
        source: "base",
        "source-layer": "waterway",
        minzoom: 11,
        layout: {
          "symbol-placement": "line",
          "text-field": name,
          "text-font": FONT,
          "text-size": 12,
        },
        paint: label,
      },
      {
        id: "road-name",
        type: "symbol",
        source: "base",
        "source-layer": "transportation_name",
        minzoom: 14,
        layout: {
          "symbol-placement": "line",
          "text-field": name,
          "text-font": FONT,
          "text-size": 12,
        },
        paint: label,
      },
      {
        id: "district",
        type: "symbol",
        source: "base",
        "source-layer": "place",
        minzoom: 11.5,
        filter: [
          "match",
          ["get", "class"],
          ["suburb", "neighbourhood", "quarter", "village"],
          true,
          false,
        ],
        layout: {
          "text-field": name,
          "text-font": FONT,
          "text-size": 13,
        },
        paint: label,
      },
      {
        id: "city",
        type: "symbol",
        source: "cities",
        minzoom: 6.5,
        layout: {
          "text-field": ["get", "name"],
          "text-font": FONT,
          "text-size": 13,
          "text-padding": 18,
          "symbol-sort-key": ["get", "order"],
        },
        paint: label,
      },
      // Unseen text that keeps city names from under the tags of the ring.
      {
        id: "reserved",
        type: "symbol",
        source: "reserved",
        layout: {
          "text-field": "0000000000000",
          "text-font": FONT,
          "text-size": 14,
          "text-allow-overlap": true,
        },
        paint: { "text-opacity": 0 },
      },
      // The fire layer is added here, under the tremors.
      {
        id: "quake-circle",
        type: "circle",
        source: "quakes",
        paint: {
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            4,
            3,
            8,
            ["+", 5, ["*", 2.6, ["get", "magnitude"]]],
          ],
          "circle-color": "transparent",
          "circle-stroke-color": c.quake,
          "circle-stroke-width": 1.6,
        },
      },
      {
        id: "quake-dot",
        type: "circle",
        source: "quakes",
        minzoom: 6,
        paint: { "circle-radius": 2, "circle-color": c.quake },
      },
      {
        id: "dim",
        type: "fill",
        source: "outside",
        paint: { "fill-color": c.background, "fill-opacity": 0.62 },
      },
    ],
  }
}
