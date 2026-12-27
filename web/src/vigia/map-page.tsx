import { useEffect, useMemo, useRef, useState } from "react"
import { LocateFixedIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { plural } from "@/lib/format"
import { inBrazil, nearestCity, type City } from "@/lib/geo"
import type { Feed } from "@/vigia/api"
import { CitySearch } from "@/vigia/city-search"
import type { Shape } from "@/vigia/map-data"
import { Mark, type Kind } from "@/vigia/marks"
import {
  countLabel,
  feedNote,
  fromCity,
  incomplete,
  items,
  notes,
  otherKinds,
  rowId,
  title,
  view,
  type Place,
  type Selected,
} from "@/vigia/model"
import { MapView } from "@/vigia/map/map-view"
import type { Layers } from "@/vigia/map/types"
import { Detail, Notice, ResultList } from "@/vigia/results"
import { useCountry, useNearby } from "@/vigia/use-data"

export interface Search {
  place: Place
  radius: number
}

const RADII = [25, 50, 100, 250]

const FILTERS: { layer: keyof Layers; kind: Kind; label: string }[] = [
  { layer: "fire", kind: "fire", label: "Fogo" },
  { layer: "weather", kind: "weather", label: "Tempo" },
  { layer: "quake", kind: "quake", label: "Tremor" },
]

interface Props extends Search {
  cities: City[]
  states: Record<string, Shape[]>
  layers: Layers
  onLayers: (layers: Layers) => void
  onSearch: (search: Search) => void
  onApi: () => void
}

export function MapPage({
  cities,
  states,
  place,
  radius,
  layers,
  onLayers,
  onSearch,
  onApi,
}: Props) {
  const answer = useNearby(place.lat, place.lon, radius)
  const outlines = useMemo(
    () => Object.values(states).flatMap((s) => s.flatMap((p) => p.rings)),
    [states]
  )
  const inside = useMemo(
    () => inBrazil(outlines, [place.lon, place.lat]),
    [outlines, place.lon, place.lat]
  )
  // Abroad there is no data, and an empty answer must not read as calm.
  const data: typeof answer = inside
    ? answer
    : {
        fires: { kind: "outside" },
        quakes: { kind: "outside" },
        warnings: { kind: "outside" },
      }
  const [more, setMore] = useState(12)
  const opened = useRef("")
  const [brazil, setBrazil] = useState(false)
  const country = useCountry()
  const [selected, setSelected] = useState<Selected>()
  const [location, setLocation] = useState<"asking" | string>()

  // Back from the detail, the focus returns to the row it came from.
  useEffect(() => {
    if (selected || !opened.current) return
    // A mark picked on the map may have no row: the map takes the focus then.
    const row =
      document.querySelector<HTMLElement>(
        `[data-row="${CSS.escape(opened.current)}"]`
      ) ?? document.querySelector<HTMLElement>("canvas.maplibregl-canvas")
    row?.focus()
    opened.current = ""
  }, [selected])

  function select(next: Selected) {
    opened.current = rowId(next)
    setSelected(next)
  }

  const shown = data && view(data, place, radius)

  function search(next: Partial<Search>) {
    setSelected(undefined)
    setBrazil(false)
    setLocation(undefined)
    setMore(12)
    opened.current = ""
    onSearch({ place, radius, ...next })
  }

  function point(lat: number, lon: number) {
    search({
      place: {
        city: nearestCity(cities, [lon, lat]),
        lat,
        lon,
        free: true,
      },
    })
  }

  function locate() {
    const failed = () =>
      setLocation(
        "Não deu para saber onde você está. Libere a localização no navegador ou digite a cidade."
      )
    if (!navigator.geolocation) return failed()
    setLocation("asking")
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // Two decimals are about one kilometre: enough for this search.
        point(+coords.latitude.toFixed(2), +coords.longitude.toFixed(2))
      },
      failed,
      { timeout: 10_000 }
    )
  }

  const lines = notes(data?.fires)
  const extraNotes =
    data && inside
      ? [
          feedNote(data.quakes, "quake"),
          feedNote(data.warnings, "warning"),
        ].filter((n) => n !== undefined)
      : []
  const complete =
    !!data &&
    (
      [
        [layers.fire, data.fires],
        [layers.weather, data.warnings],
        [layers.quake, data.quakes],
      ] as const
    ).every(([on, feed]) => !on || !incomplete(feed))
  // Until the whole country arrives, or if it fails, the map has what the
  // search brought, and says so: an empty area must not read as no fire.
  const allFires = country.fires?.kind === "data"
  const mapFires = useMemo(
    () => items(allFires ? country.fires : answer?.fires),
    [allFires, country.fires, answer?.fires]
  )
  const mapQuakes = useMemo(() => items(country.quakes), [country.quakes])
  const mapWarnings = useMemo(() => items(country.warnings), [country.warnings])
  const near = place.free ? "do seu ponto" : `de ${place.city.name}`
  const fireNote = !country.fires
    ? "Carregando os focos do Brasil"
    : !allFires
      ? answer?.fires.kind === "data"
        ? `Não deu para carregar os focos do Brasil. O mapa mostra só os de perto ${near}.`
        : "Não deu para carregar os focos no mapa. Isso não quer dizer que não há fogo."
      : brazil && mapFires.length
        ? `${plural(mapFires.length, "foco de calor", "focos de calor")} no Brasil nas últimas 48 horas.`
        : undefined
  // A layer that failed is named, or an empty map would read as calm.
  const layerNote = (
    feed: Feed<unknown> | undefined,
    kind: "quake" | "warning"
  ) =>
    feed && (brazil || feed.kind !== "data") ? feedNote(feed, kind) : undefined
  const mapNotes = [
    fireNote,
    country.fires && (!country.quakes || !country.warnings)
      ? "Carregando tremores e avisos"
      : undefined,
    ...(brazil
      ? notes(country.fires)
          .filter((n) => n.warning)
          .map((n) => n.text)
      : []),
    layerNote(country.quakes, "quake"),
    layerNote(country.warnings, "warning"),
  ].filter((n) => n !== undefined)
  const counts: Record<keyof Layers, [Feed<unknown> | undefined, number]> = {
    fire: [data?.fires, shown?.fires.length ?? 0],
    weather: [data?.warnings, shown?.warnings.length ?? 0],
    quake: [data?.quakes, shown?.quakes.length ?? 0],
  }

  return (
    <main className="vigia-layout">
      <div className="grid content-start gap-5 p-5 area-search wide:border-r wide:p-6">
        <div className="grid gap-3.5">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <CitySearch
                cities={cities}
                city={place.free ? null : place.city}
                onCity={(city) => search({ place: fromCity(city) })}
              />
            </div>
            <Button
              variant="outline"
              size="icon"
              className="size-12"
              aria-label="Usar minha localização"
              title="Usar minha localização"
              onClick={locate}
              disabled={location === "asking"}
            >
              <LocateFixedIcon />
            </Button>
          </div>
          {location && location !== "asking" && (
            <p role="alert" className="text-sm font-semibold">
              {location}
            </p>
          )}
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            aria-label="Raio"
            className="grid w-full grid-cols-4"
            value={String(radius)}
            onValueChange={(value) => {
              if (value) search({ radius: Number(value) })
            }}
          >
            {RADII.map((r) => (
              <ToggleGroupItem
                key={r}
                value={String(r)}
                className="h-11 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
              >
                {r} km
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        <div aria-live="polite" aria-busy={!data} className="grid gap-2">
          <h1 className="text-answer wide:text-answer-wide">
            {title(data?.fires, shown?.fires.length ?? 0, place, radius)}
          </h1>
          {data && shown ? (
            <>
              {inside && <p>{otherKinds(data, shown)}</p>}
              {lines.map((line) =>
                line.warning ? (
                  <Notice key={line.text}>{line.text}</Notice>
                ) : (
                  <p key={line.text} className="text-sm text-muted-foreground">
                    {line.text}
                  </p>
                )
              )}
            </>
          ) : (
            <>
              <Skeleton className="h-4.5 w-4/5" />
              <Skeleton className="h-4.5 w-3/5" />
            </>
          )}
        </div>

        <div
          role="group"
          aria-label="O que mostrar"
          className="grid grid-cols-3 gap-2"
        >
          {FILTERS.map(({ layer, kind, label }) => (
            <Toggle
              key={layer}
              variant="outline"
              className="h-11 gap-1.5 px-1.5 aria-pressed:bg-transparent data-[state=off]:border-dashed data-[state=off]:text-muted-foreground data-[state=off]:line-through"
              pressed={layers[layer]}
              onPressedChange={(on) => onLayers({ ...layers, [layer]: on })}
            >
              <Mark kind={kind} />
              {label}{" "}
              <b className="font-semibold tabular-nums">
                {countLabel(...counts[layer])}
              </b>
              {countLabel(...counts[layer]) === "?" && (
                <span className="sr-only">sem dado</span>
              )}
            </Toggle>
          ))}
        </div>
      </div>

      <div className="area-map relative overflow-hidden border-y wide:border-y-0">
        <MapView
          brazil={brazil}
          place={place}
          radius={radius}
          cities={cities}
          states={states}
          fires={mapFires}
          quakes={mapQuakes}
          warnings={mapWarnings}
          layers={layers}
          selected={selected}
          notes={mapNotes}
          onSelect={select}
          onPoint={point}
          onBrazil={() => {
            setSelected(undefined)
            setBrazil(true)
          }}
          onHome={() => {
            setSelected(undefined)
            setBrazil(false)
          }}
        />
      </div>

      <div className="content-start px-5 pt-1 pb-5 area-results wide:border-r wide:px-6 wide:pt-0">
        {selected ? (
          <Detail
            selected={selected}
            onBack={() => setSelected(undefined)}
            onApi={onApi}
          />
        ) : data && shown ? (
          <ResultList
            key={`${place.lat},${place.lon},${radius}`}
            shown={shown}
            layers={layers}
            notes={extraNotes}
            complete={complete}
            more={more}
            onMore={setMore}
            onSelect={select}
          />
        ) : (
          <div className="grid gap-4 pt-5">
            <Skeleton className="h-4.5" />
            <Skeleton className="h-4.5" />
            <Skeleton className="h-4.5" />
          </div>
        )}
      </div>
    </main>
  )
}
