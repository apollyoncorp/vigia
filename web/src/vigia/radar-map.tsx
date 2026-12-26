import { useEffect, useId, useMemo, useState } from "react"

import { distanceKm, nearestCity, type City, type Ring } from "@/lib/geo"
import { number } from "@/lib/format"
import { overlaps, useMesh, type Box, type Shape } from "@/vigia/map-data"
import {
  placeName,
  side,
  warningRings,
  type Place,
  type Seen,
  type Selected,
} from "@/vigia/model"
import type { Fire, Quake, Warning } from "@/vigia/api"

export interface Layers {
  fire: boolean
  weather: boolean
  quake: boolean
}

interface Props {
  brazil: boolean
  place: Place
  radius: number
  cities: City[]
  states: Record<string, Shape[]>
  fires: Seen<Fire>[]
  quakes: Seen<Quake>[]
  warnings: Warning[]
  layers: Layers
  selected?: Selected
  onSelect: (selected: Selected) => void
  onPoint: (lat: number, lon: number) => void
}

function useSize() {
  const [node, setNode] = useState<SVGSVGElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    if (!node) return
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      setSize({ w: Math.round(width), h: Math.round(height) })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])
  return { setNode, ...size }
}

export default function RadarMap({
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
  onSelect,
  onPoint,
}: Props) {
  const id = useId()
  const { setNode, w: W, h: H } = useSize()
  const small = W < 500
  const x0 = brazil ? -53.8 : place.lon
  const y0 = brazil ? -14.6 : place.lat
  const shrink = brazil ? 1 : Math.cos((y0 * Math.PI) / 180)
  /** Radius of the ring on screen. */
  const ring = Math.max(10, Math.min(W, H) / 2 - (small ? 34 : 58))
  const scale = brazil ? Math.min(W / 43, H / 42) : ring / (radius / 111.2)
  const X = (lon: number) => W / 2 + (lon - x0) * shrink * scale
  const Y = (lat: number) => H / 2 - (lat - y0) * scale
  const box = useMemo<Box | undefined>(() => {
    if (!W || !H || !scale) return
    return [
      x0 - W / 2 / scale / shrink,
      y0 - H / 2 / scale,
      x0 + W / 2 / scale / shrink,
      y0 + H / 2 / scale,
    ]
  }, [W, H, scale, x0, y0, shrink])
  const inBox = (lon: number, lat: number) =>
    !!box && lon > box[0] && lon < box[2] && lat > box[1] && lat < box[3]

  const path = (rings: Ring[]) =>
    rings
      .map(
        (r) =>
          "M" +
          r.map(([a, b]) => `${X(a).toFixed(1)} ${Y(b).toFixed(1)}`).join("L") +
          "Z"
      )
      .join("")

  const mesh = useMesh(states, brazil ? undefined : box)
  const statePath = box
    ? path(Object.values(states).flatMap((s) => s.flatMap((p) => p.rings)))
    : ""
  const meshPath =
    box && !brazil
      ? path(mesh.filter((m) => overlaps(m.box, box)).flatMap((m) => m.rings))
      : ""

  const target =
    selected?.kind === "fire"
      ? selected.fire
      : selected?.kind === "quake"
        ? selected.quake
        : undefined

  /** Where the tag of the selected item goes, so no city name sits under it. */
  const targetTag = target && {
    x: Math.min(W - 70, Math.max(70, X(target.item.longitude))),
    y:
      Y(target.item.latitude) > H / 2
        ? Y(target.item.latitude) + 32
        : Y(target.item.latitude) - 22,
  }

  /** Names that fit, nearest first, never over another one. */
  const labels: { city: City; x: number; y: number }[] = []
  if (box && !brazil) {
    const taken = [
      [W / 2, H / 2],
      [W / 2, H / 2 - ring / 2],
      [W / 2 + ring * 0.7, H / 2 - ring * 0.7],
    ]
    if (targetTag) taken.push([targetTag.x, targetTag.y])
    const near = cities
      .filter((c) => inBox(c.lon, c.lat))
      .sort(
        (a, b) =>
          (a.lon - x0) ** 2 +
          (a.lat - y0) ** 2 -
          ((b.lon - x0) ** 2 + (b.lat - y0) ** 2)
      )
    for (const city of near) {
      const x = X(city.lon)
      const y = Y(city.lat)
      const half = city.name.length * 3.6
      if (Math.hypot(Math.abs(x - W / 2) + half, y - H / 2) > ring - 10)
        continue
      if (taken.some(([a, b]) => Math.abs(a - x) < 104 && Math.abs(b - y) < 44))
        continue
      taken.push([x, y])
      labels.push({ city, x, y })
      if (labels.length > 23) break
    }
  }

  const hatched =
    selected?.kind === "weather"
      ? [selected.warning]
      : brazil
        ? warnings.filter((a) => a.in_force)
        : warnings.filter((a) => a.in_force).slice(0, 1)

  const square = brazil ? 2.2 : small ? 6 : 7
  const fireDots = layers.fire
    ? fires
        .filter((f) => brazil || inBox(f.item.longitude, f.item.latitude))
        .map(
          (f) =>
            `M${(X(f.item.longitude) - square / 2).toFixed(1)} ${(Y(f.item.latitude) - square / 2).toFixed(1)}h${square}v${square}h${-square}z`
        )
        .join("")
    : ""

  function click(event: React.MouseEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    if (!brazil) {
      let best: Selected | undefined
      let distance = 16
      const test = (lon: number, lat: number, what: Selected) => {
        const d = Math.hypot(X(lon) - x, Y(lat) - y)
        if (d < distance) {
          distance = d
          best = what
        }
      }
      if (layers.fire)
        for (const fire of fires)
          test(fire.item.longitude, fire.item.latitude, { kind: "fire", fire })
      if (layers.quake)
        for (const quake of quakes)
          test(quake.item.longitude, quake.item.latitude, {
            kind: "quake",
            quake,
          })
      if (best) return onSelect(best)
    }
    const lon = x0 + (x - W / 2) / scale / shrink
    const lat = y0 - (y - H / 2) / scale
    const near = nearestCity(cities, [lon, lat])
    // A click far from any city centre is out at sea or abroad.
    if (distanceKm([near.lon, near.lat], [lon, lat]) > 400) return
    onPoint(+lat.toFixed(2), +lon.toFixed(2))
  }

  const cx = W / 2
  const cy = H / 2
  let ticks = ""
  for (let g = 0; g < 360; g += 5) {
    const length = g % 45 === 0 ? 14 : g % 15 === 0 ? 9 : 5
    const u = Math.sin((g * Math.PI) / 180)
    const v = -Math.cos((g * Math.PI) / 180)
    ticks += `M${(cx + u * ring).toFixed(1)} ${(cy + v * ring).toFixed(1)}L${(cx + u * (ring + length)).toFixed(1)} ${(cy + v * (ring + length)).toFixed(1)}`
  }

  const tag = (x: number, y: number, text: string) => (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      className="fill-foreground stroke-background text-map font-semibold"
      strokeWidth="4"
      paintOrder="stroke"
    >
      {text}
    </text>
  )

  return (
    <svg
      ref={setNode}
      role="img"
      aria-label={
        brazil
          ? "Mapa do Brasil com os focos, tremores e avisos"
          : `Mapa com raio de ${radius} km em volta ${placeName(place)}`
      }
      className="block size-full cursor-crosshair touch-manipulation"
      onClick={click}
    >
      {box && (
        <>
          <defs>
            <pattern
              id={`${id}hatch`}
              width="13"
              height="13"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <path
                d="M0 0V13"
                className="stroke-weather"
                strokeWidth="1.4"
                opacity="0.42"
              />
            </pattern>
            <clipPath id={`${id}ring`}>
              <circle cx={cx} cy={cy} r={ring} />
            </clipPath>
          </defs>
          <path
            d={statePath}
            fillRule="evenodd"
            className={brazil ? "fill-land stroke-line-strong" : "fill-land"}
            strokeWidth="0.7"
          />
          {!brazil && (
            <>
              <path d={meshPath} fill="none" className="stroke-border" />
              <path
                d={statePath}
                fill="none"
                className="stroke-line-strong"
                strokeWidth="1.4"
              />
            </>
          )}
          {layers.weather && (
            <g clipPath={brazil ? undefined : `url(#${id}ring)`}>
              {hatched.map((a) => (
                <path
                  key={a.id}
                  d={path(warningRings(a))}
                  fill={`url(#${id}hatch)`}
                  className="stroke-weather"
                  strokeWidth={brazil ? 1 : 1.4}
                />
              ))}
            </g>
          )}
          {labels.map(({ city, x, y }) => (
            <text
              key={`${city.name}${city.state}`}
              x={x.toFixed(0)}
              y={y.toFixed(0)}
              textAnchor="middle"
              className="fill-muted-foreground stroke-land text-map"
              strokeWidth="3"
              paintOrder="stroke"
            >
              {city.name}
            </text>
          ))}
          {fireDots && (
            <path
              d={fireDots}
              data-fires=""
              className={brazil ? "fill-fire" : "fill-fire stroke-land"}
              strokeWidth="0.8"
              // All outlines first: one square must not cover its neighbour.
              paintOrder="stroke"
            />
          )}
          {layers.quake &&
            quakes
              .filter((q) => brazil || inBox(q.item.longitude, q.item.latitude))
              .map((q) => (
                <g key={q.item.id} className="stroke-quake">
                  <circle
                    cx={X(q.item.longitude)}
                    cy={Y(q.item.latitude)}
                    r={
                      brazil ? 3 : 5 + Math.max(0, q.item.magnitude ?? 0) * 2.6
                    }
                    fill="none"
                    strokeWidth="1.6"
                  />
                  {!brazil && (
                    <circle
                      cx={X(q.item.longitude)}
                      cy={Y(q.item.latitude)}
                      r="2"
                      stroke="none"
                      className="fill-quake"
                    />
                  )}
                </g>
              ))}
          {!brazil && (
            <>
              <path
                d={`M0 0H${W}V${H}H0ZM${cx - ring} ${cy}a${ring} ${ring} 0 1 0 ${2 * ring} 0a${ring} ${ring} 0 1 0 ${-2 * ring} 0Z`}
                fillRule="evenodd"
                className="fill-background"
                opacity="0.62"
              />
              <circle
                cx={cx}
                cy={cy}
                r={ring}
                fill="none"
                className="stroke-foreground"
                strokeWidth="2"
              />
              <circle
                cx={cx}
                cy={cy}
                r={ring / 2}
                fill="none"
                className="stroke-line-strong"
                strokeDasharray="2 6"
              />
              <path d={ticks} className="stroke-foreground" strokeWidth="1.4" />
              {(
                [
                  ["N", 0, -1],
                  ["L", 1, 0],
                  ["S", 0, 1],
                  ["O", -1, 0],
                ] as const
              ).map(([name, u, v]) => (
                <text
                  key={name}
                  x={cx + u * (ring + (small ? 24 : 28))}
                  y={cy + v * (ring + (small ? 24 : 28)) + 5}
                  textAnchor="middle"
                  className="fill-foreground text-sm font-semibold"
                >
                  {name}
                </text>
              ))}
              {tag(cx, cy - ring / 2 + 4, `${number(radius / 2)} km`)}
              {tag(
                cx + (ring + 18) * 0.707 + (small ? 18 : 24),
                cy - (ring + 18) * 0.707,
                `${radius} km`
              )}
              {target && (
                <>
                  <path
                    d={`M${cx} ${cy}L${cx + Math.sin((target.degrees * Math.PI) / 180) * (ring + 16)} ${cy - Math.cos((target.degrees * Math.PI) / 180) * (ring + 16)}`}
                    className="stroke-foreground"
                    strokeWidth="2"
                  />
                  <circle
                    cx={X(target.item.longitude)}
                    cy={Y(target.item.latitude)}
                    r="13"
                    fill="none"
                    className="stroke-foreground"
                    strokeWidth="2.4"
                  />
                  {tag(
                    targetTag!.x,
                    targetTag!.y,
                    `${number(Math.round(target.km))} km, ${side(target.degrees)}`
                  )}
                </>
              )}
              <path
                d={`M${cx - 9} ${cy}h18M${cx} ${cy - 9}v18`}
                className="stroke-foreground"
                strokeWidth="2.4"
              />
              {!target &&
                tag(cx, cy + 26, place.free ? "Seu ponto" : place.city.name)}
            </>
          )}
        </>
      )}
    </svg>
  )
}
