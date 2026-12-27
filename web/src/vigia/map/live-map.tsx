import { useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type * as GeoJSON from "geojson"
import {
  Map as MapLibre,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
} from "maplibre-gl"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"
import "maplibre-gl/dist/maplibre-gl.css"
import { MinusIcon, PlusIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { distanceKm, nearestCity, type City, type Ring } from "@/lib/geo"
import type { Fire, Quake, Warning } from "@/vigia/api"
import { useMesh, type Box } from "@/vigia/map-data"
import { FireLayer, type Rgb } from "@/vigia/map/fire-layer"
import { circle, metersPerPixel, zoomForRadius } from "@/vigia/map/geometry"
import { RingOverlay, type Frame } from "@/vigia/map/ring-overlay"
import { EMPTY, mapStyle, tokenColors } from "@/vigia/map/style"
import type { MapProps } from "@/vigia/map/types"
import { placeName, seen } from "@/vigia/model"

setWorkerUrl(workerUrl)

const BRAZIL: [[number, number], [number, number]] = [
  [-74.5, -34.2],
  [-34.5, 5.6],
]
const BOUNDS: [[number, number], [number, number]] = [
  [-105, -50],
  [-5, 25],
]

/** MapLibre draws with WebGL 2. */
const canDraw = () => !!document.createElement("canvas").getContext("webgl2")

/** Marks a camera move as asked by the person, not by the search. */
const ASKED = { asked: true }

const rgb = (color: string) =>
  color
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map((n) => Number(n) / 255) as Rgb

const features = (
  list: [GeoJSON.Geometry, GeoJSON.GeoJsonProperties?][]
): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: list.map(([geometry, properties = {}]) => ({
    type: "Feature",
    geometry,
    properties,
  })),
})

const polygon = (ring: Ring): GeoJSON.Polygon => ({
  type: "Polygon",
  coordinates: [ring],
})

const point = (lon: number, lat: number): GeoJSON.Point => ({
  type: "Point",
  coordinates: [lon, lat],
})

export default function LiveMap(props: MapProps) {
  const {
    brazil,
    place,
    radius,
    cities,
    states,
    fires,
    quakes,
    warnings,
    layers,
    selected,
    notes,
  } = props
  const container = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const [map, setMap] = useState<MapLibre>()
  const [fireLayer] = useState(() => new FireLayer())
  const [frame, setFrame] = useState<Frame>()
  const [box, setBox] = useState<Box>()
  const [away, setAway] = useState({ moved: false, off: false })
  const [baseDown, setBaseDown] = useState(false)
  const [drawable] = useState(canDraw)
  const mesh = useMesh(states, box)

  useEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    const touch = window.matchMedia("(pointer: coarse)").matches
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const dark = window.matchMedia("(prefers-color-scheme: dark)")
    if (!drawable) return
    const instance = new MapLibre({
      container: container.current!,
      style: mapStyle(tokenColors()),
      center: [latest.current.place.lon, latest.current.place.lat],
      zoom: 7,
      minZoom: 2.5,
      maxZoom: 17,
      maxBounds: BOUNDS,
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      attributionControl: false,
      cooperativeGestures: touch,
      fadeDuration: 120,
      locale: {
        "Map.Title":
          "Mapa. Use as setas para mover e as teclas mais e menos para aproximar ou afastar.",
        "CooperativeGesturesHandler.MobileHelpText":
          "Use dois dedos para mover o mapa",
        "CooperativeGesturesHandler.MacHelpText":
          "Segure ⌘ e role para aproximar ou afastar",
        "CooperativeGesturesHandler.WindowsHelpText":
          "Segure Ctrl e role para aproximar ou afastar",
      },
    })
    instance.touchZoomRotate.disableRotation()
    instance.keyboard.disableRotation()
    // Inertia under reduced motion would arrive as a jump.
    if (still) instance.dragPan.enable({ maxSpeed: 0 })
    instance.addControl(new ScaleControl({ maxWidth: 96 }), "bottom-left")

    const paintFires = () => {
      const c = tokenColors()
      fireLayer.setColors(rgb(c.fire), rgb(c.land))
    }
    const theme = () => {
      for (const layer of mapStyle(tokenColors()).layers) {
        if (!("paint" in layer)) continue
        for (const [key, value] of Object.entries(layer.paint ?? {}))
          instance.setPaintProperty(layer.id, key as never, value as never)
      }
      paintFires()
    }
    dark.addEventListener("change", theme)

    instance.on("style.load", () => {
      paintFires()
      instance.addLayer(fireLayer, "quake-circle")
      setMap(instance)
    })

    instance.on("error", (event) => {
      if ((event as { sourceId?: string }).sourceId === "base")
        setBaseDown(true)
      else console.warn(event.error.message)
    })
    instance.on("sourcedata", (event) => {
      if (event.sourceId === "base" && event.tile) setBaseDown(false)
    })

    const measure = () => {
      const now = latest.current
      const { clientWidth: w, clientHeight: h } = instance.getContainer()
      const at = instance.project([now.place.lon, now.place.lat])
      const r =
        (now.radius * 1000) / metersPerPixel(now.place.lat, instance.getZoom())
      const selected = now.selected
      const item =
        selected?.kind === "fire"
          ? selected.fire.item
          : selected?.kind === "quake"
            ? selected.quake.item
            : undefined
      const target = item && instance.project([item.longitude, item.latitude])
      // In the same frame as the canvas, or the ring trails behind the map.
      flushSync(() => {
        setFrame((before) => {
          const next = { w, h, x: at.x, y: at.y, r, target }
          return JSON.stringify(before) === JSON.stringify(next) ? before : next
        })
        setAway((before) => {
          const off =
            before.moved && Math.hypot(at.x - w / 2, at.y - h / 2) > 24
          return off === before.off ? before : { ...before, off }
        })
      })
    }
    instance.on("render", measure)

    // A person moved the map: dragging, wheel, pinch, double click or keys.
    instance.on("movestart", (event) => {
      const by = event as { originalEvent?: Event; asked?: boolean }
      if (by.originalEvent || by.asked)
        setAway((before) =>
          before.moved ? before : { ...before, moved: true }
        )
    })

    const settle = () => {
      const view = instance.getBounds()
      setBox(
        instance.getZoom() >= 6.2
          ? [view.getWest(), view.getSouth(), view.getEast(), view.getNorth()]
          : undefined
      )
    }
    instance.on("moveend", settle)

    // A double click zooms: the place under it is only searched when no second
    // click follows.
    let pending = 0
    const forget = () => window.clearTimeout(pending)
    instance.on("dblclick", forget)
    // Any move of the map, or a new search, drops the click still waiting.
    instance.on("movestart", forget)
    instance.on("click", (event: MapMouseEvent) => {
      forget()
      const now = latest.current
      const { x, y } = event.point
      // The nearest mark under the pointer wins over the empty point.
      const a = instance.unproject([x - 16, y + 16])
      const b = instance.unproject([x + 16, y - 16])
      let best = 16
      let hit: (() => void) | undefined
      const test = (item: Fire | Quake, pick: () => void) => {
        if (
          item.longitude < a.lng ||
          item.longitude > b.lng ||
          item.latitude < a.lat ||
          item.latitude > b.lat
        )
          return
        const p = instance.project([item.longitude, item.latitude])
        const d = Math.hypot(p.x - x, p.y - y)
        if (d < best) {
          best = d
          hit = pick
        }
      }
      // From the whole country a mark is too small to be what was aimed at.
      if (instance.getZoom() >= 6) {
        if (now.layers.fire)
          for (const fire of now.fires)
            test(fire, () =>
              now.onSelect({ kind: "fire", fire: seen(fire, now.place) })
            )
        if (now.layers.quake)
          for (const quake of now.quakes)
            test(quake, () =>
              now.onSelect({ kind: "quake", quake: seen(quake, now.place) })
            )
      }
      if (hit) return hit()
      const { lng, lat } = event.lngLat
      const near = nearestCity(now.cities, [lng, lat])
      // A click far from any city centre is out at sea or abroad.
      if (distanceKm([near.lon, near.lat], [lng, lat]) > 400) return
      if (event.originalEvent.detail > 1) return
      pending = window.setTimeout(
        () => latest.current.onPoint(+lat.toFixed(2), +lng.toFixed(2)),
        250
      )
    })

    return () => {
      forget()
      dark.removeEventListener("change", theme)
      instance.remove()
      setMap(undefined)
    }
  }, [fireLayer, drawable])

  /** Where the camera goes for the current search. */
  const home = useMemo(
    () => ({ lat: place.lat, lon: place.lon, radius, brazil }),
    [place.lat, place.lon, radius, brazil]
  )
  const moved = useRef(false)
  useEffect(() => {
    moved.current = away.moved
  }, [away.moved])

  const go = useMemo(
    () => (animate: boolean) => {
      if (!map) return
      moved.current = false
      setAway({ moved: false, off: false })
      const duration = animate ? 600 : 0
      if (home.brazil) {
        map.fitBounds(BRAZIL, { padding: 12, duration })
        return
      }
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      const ring = Math.max(10, Math.min(w, h) / 2 - (w < 500 ? 34 : 58))
      map.easeTo({
        center: [home.lon, home.lat],
        zoom: zoomForRadius(home.lat, home.radius, ring),
        duration,
      })
    },
    [map, home]
  )

  const started = useRef(false)
  useEffect(() => {
    if (!map) return
    go(started.current)
    started.current = true
    // The ring keeps fitting the box until the person takes the map.
    const fit = () => {
      if (!moved.current) go(false)
    }
    map.on("resize", fit)
    return () => {
      map.off("resize", fit)
    }
  }, [map, go])

  const set = useMemo(
    () => (source: string, data: GeoJSON.FeatureCollection) => {
      void map?.getSource<GeoJSONSource>(source)?.setData(data)
    },
    [map]
  )

  useEffect(() => {
    set(
      "states",
      features(
        Object.values(states).flatMap((s) =>
          s.flatMap((p) =>
            p.rings.map((r) => [polygon(r)] as [GeoJSON.Polygon])
          )
        )
      )
    )
  }, [set, states])

  useEffect(() => {
    set(
      "mesh",
      features(
        mesh.flatMap((m) =>
          m.rings.map((r) => [polygon(r)] as [GeoJSON.Polygon])
        )
      )
    )
  }, [set, mesh])

  useEffect(() => {
    const order = (c: City) =>
      (c.lon - place.lon) ** 2 + (c.lat - place.lat) ** 2
    set(
      "cities",
      features(
        cities
          // The searched city has its own tag.
          .filter((c) => place.free || c !== place.city)
          .map((c) => [point(c.lon, c.lat), { name: c.name, order: order(c) }])
      )
    )
  }, [set, cities, place])

  useEffect(() => {
    if (!map) return
    const reserve = () => {
      if (brazil) return set("reserved", EMPTY)
      const at = map.project([place.lon, place.lat])
      const r = (radius * 1000) / metersPerPixel(place.lat, map.getZoom())
      const spots: [number, number][] = [
        [at.x, at.y + 16],
        [at.x, at.y - r / 2],
        [at.x + r * 0.707 + 30, at.y - r * 0.707 - 10],
      ]
      set(
        "reserved",
        features(
          spots.map((spot) => {
            const { lng, lat } = map.unproject(spot)
            return [point(lng, lat)]
          })
        )
      )
    }
    reserve()
    map.on("zoomend", reserve)
    return () => {
      map.off("zoomend", reserve)
    }
  }, [map, set, brazil, place, radius])

  useEffect(() => {
    set(
      "outside",
      brazil
        ? EMPTY
        : features([
            [
              {
                type: "Polygon",
                coordinates: [
                  [
                    [-180, -85],
                    [180, -85],
                    [180, 85],
                    [-180, 85],
                    [-180, -85],
                  ],
                  circle(place.lat, place.lon, radius),
                ],
              },
            ],
          ])
    )
  }, [set, brazil, place.lat, place.lon, radius])

  const shownWarnings = useMemo(() => {
    if (!layers.weather) return []
    const list = warnings.filter((w) => w.in_force)
    // The chosen one always shows: still to come, or not in the country list.
    if (
      selected?.kind === "weather" &&
      !list.some((w) => w.id === selected.warning.id)
    )
      list.push(selected.warning)
    return list
  }, [warnings, layers.weather, selected])

  useEffect(() => {
    const chosen = selected?.kind === "weather" ? selected.warning.id : -1
    set(
      "warnings",
      features(
        shownWarnings.map((w: Warning) => [
          w.area as GeoJSON.Polygon,
          { selected: w.id === chosen },
        ])
      )
    )
  }, [set, shownWarnings, selected])

  useEffect(() => {
    set(
      "quakes",
      features(
        layers.quake
          ? quakes.map((q) => [
              point(q.longitude, q.latitude),
              { magnitude: Math.max(0, q.magnitude ?? 0) },
            ])
          : []
      )
    )
  }, [set, quakes, layers.quake])

  useEffect(() => fireLayer.setFires(fires), [fireLayer, fires])
  useEffect(() => fireLayer.setVisible(layers.fire), [fireLayer, layers.fire])

  // A chosen item that is off the screen is brought to the middle.
  useEffect(() => {
    if (!map) return
    const item =
      selected?.kind === "fire"
        ? selected.fire.item
        : selected?.kind === "quake"
          ? selected.quake.item
          : undefined
    if (item && !map.getBounds().contains([item.longitude, item.latitude])) {
      map.easeTo({ center: [item.longitude, item.latitude] }, ASKED)
    }
    map.triggerRepaint()
  }, [map, selected, place, radius])

  const focusMap = () => map?.getCanvas().focus({ preventScroll: true })

  function searchHere() {
    if (!map) return
    focusMap()
    const { lng, lat } = map.getCenter()
    props.onPoint(+lat.toFixed(2), +lng.toFixed(2))
  }

  function zoom(step: number) {
    if (!map) return
    map.easeTo({ zoom: map.getZoom() + step, duration: 250 }, ASKED)
  }

  if (!drawable)
    return (
      <p className="grid size-full place-content-center p-6 text-center">
        O mapa não abre neste navegador. Veja na lista o que há perto{" "}
        {place.free ? "do seu ponto" : `de ${place.city.name}`}.
      </p>
    )

  const lines = baseDown
    ? [...notes, "Ruas e rios não carregaram agora."]
    : notes

  return (
    <div className="relative size-full">
      <div ref={container} className="size-full" />
      {frame && !brazil && (
        <RingOverlay
          frame={frame}
          radius={radius}
          name={place.free ? "Seu ponto" : place.city.name}
          target={
            selected?.kind === "fire"
              ? selected.fire
              : selected?.kind === "quake"
                ? selected.quake
                : undefined
          }
        />
      )}
      <span className="sr-only">
        {brazil
          ? "Mapa do Brasil com os focos, tremores e avisos"
          : `Mapa com raio de ${radius} km em volta ${placeName(place)}`}
      </span>
      <div className="absolute top-3 right-3 left-3 flex flex-wrap gap-2">
        {(!brazil || box) && (
          <Button
            variant="outline"
            className="h-9 bg-background px-3 dark:bg-background"
            onClick={() => {
              focusMap()
              if (brazil) go(true)
              else props.onBrazil()
            }}
          >
            Ver o Brasil
          </Button>
        )}
        {(brazil || away.moved) && (
          <Button
            variant="outline"
            className="h-9 bg-background px-3 dark:bg-background"
            onClick={() => {
              focusMap()
              if (brazil) props.onHome()
              else go(true)
            }}
          >
            {place.free
              ? "Voltar ao seu ponto"
              : `Voltar para ${place.city.name}`}
          </Button>
        )}
      </div>
      <div className="absolute right-3 bottom-12 grid gap-1">
        <Button
          variant="outline"
          size="icon"
          className="size-9 bg-background dark:bg-background"
          aria-label="Aproximar"
          title="Aproximar"
          onClick={() => zoom(1)}
        >
          <PlusIcon />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="size-9 bg-background dark:bg-background"
          aria-label="Afastar"
          title="Afastar"
          onClick={() => zoom(-1)}
        >
          <MinusIcon />
        </Button>
      </div>
      <div className="pointer-events-none absolute right-14 bottom-12 left-3 grid justify-items-center gap-2">
        {(brazil ? box && away.moved : away.off) && (
          <Button
            variant="outline"
            className="pointer-events-auto h-9 bg-background px-4 dark:bg-background"
            onClick={searchHere}
          >
            Buscar aqui
          </Button>
        )}
        <div role="status" className="justify-self-start">
          {lines.length > 0 && (
            <div className="grid max-w-80 gap-1 bg-background px-1.5 py-1 text-xs">
              {lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
          )}
        </div>
      </div>
      <p className="absolute right-2 bottom-1.5 max-w-60 bg-background px-1.5 py-0.5 text-right text-xs text-muted-foreground sm:max-w-none">
        <a href="https://openfreemap.org" target="_blank" rel="noreferrer">
          OpenFreeMap
        </a>{" "}
        <a href="https://openmaptiles.org" target="_blank" rel="noreferrer">
          © OpenMapTiles
        </a>{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          Data from OpenStreetMap
        </a>
        . Divisas: IBGE
      </p>
    </div>
  )
}
