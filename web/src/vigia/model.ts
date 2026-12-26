/** What the screen shows, worked out from what the API answered. */
import {
  bearingDeg,
  distanceKm,
  sideName,
  type City,
  type Point,
  type Ring,
} from "@/lib/geo"
import { clock, date, dayLabel, duration, plural } from "@/lib/format"
import type { Feed, Fire, Located, Quake, Source, Warning } from "@/vigia/api"
import type { Nearby } from "@/vigia/use-data"

/** The place searched: a city, or a point picked on the map. */
export interface Place {
  city: City
  lat: number
  lon: number
  free: boolean
}

export const fromCity = (city: City): Place => ({
  city,
  lat: city.lat,
  lon: city.lon,
  free: false,
})

export const placeName = (place: Place) =>
  place.free ? `do ponto perto de ${place.city.name}` : `de ${place.city.name}`

export interface Seen<T> {
  item: T
  km: number
  degrees: number
}

export function seen<T extends Located>(item: T, place: Place): Seen<T> {
  const from: Point = [place.lon, place.lat]
  const to: Point = [item.longitude, item.latitude]
  return {
    item,
    km: item.distance_km ?? distanceKm(from, to),
    degrees: item.bearing_deg ?? bearingDeg(from, to),
  }
}

export const items = <T>(feed: Feed<T> | undefined): T[] =>
  feed?.kind === "data" ? feed.items : []

export interface View {
  fires: Seen<Fire>[]
  quakes: Seen<Quake>[]
  warnings: Warning[]
}

/** What is inside the ring. A warning counts when it covers the point. */
export function view(data: Nearby, place: Place, radius: number): View {
  return {
    fires: items(data.fires)
      .map((f) => seen(f, place))
      .filter((f) => f.km <= radius),
    quakes: items(data.quakes)
      .map((q) => seen(q, place))
      .filter((q) => q.km <= radius)
      .sort((a, b) => b.item.occurred_at.localeCompare(a.item.occurred_at)),
    warnings: items(data.warnings)
      .filter((w) => w.distance_km === 0)
      .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
  }
}

const partial = (source: Source) =>
  source.status === "partial" || source.warning !== undefined

/** Something may be missing from this answer, so a zero means nothing. */
export const incomplete = (feed: Feed<unknown>) =>
  feed.kind !== "data" || partial(feed.source) || feed.source.status === "stale"

/** A number for the filter, or "?" when it cannot be known. */
export const countLabel = (feed: Feed<unknown> | undefined, n: number) =>
  feed?.kind === "data" && (n > 0 || !incomplete(feed))
    ? n.toLocaleString("pt-BR")
    : "?"

export function title(
  feed: Feed<Fire> | undefined,
  count: number,
  place: Place,
  radius: number
): string {
  // Number and unit never break apart.
  const at = `a até ${radius}\u00a0km ${placeName(place)}`
  if (!feed) return `Procurando perto ${placeName(place)}`
  if (feed.kind === "offline") return "Não deu para buscar os dados agora"
  if (feed.kind === "limited") return "Muitas consultas seguidas"
  if (feed.kind === "outside") return "Este ponto fica fora do Brasil"
  if (feed.kind !== "data") return "Sem dado de fogo agora"
  if (count) {
    // The list stopped before the ring did: there are more than were counted.
    const cut =
      feed.items.length < feed.total &&
      (feed.items.at(-1)?.distance_km ?? 0) <= radius
    return `${cut ? "Mais de " : ""}${plural(count, "foco de calor", "focos de calor")} ${at}`
  }
  return incomplete(feed)
    ? `Não dá para saber se há fogo a menos de ${radius}\u00a0km ${placeName(place)}`
    : `Nenhum foco de calor ${at}`
}

/** The second sentence: tremors and weather warnings. */
export function otherKinds(data: Nearby, shown: View): string {
  const { quakes, warnings } = data
  // Abroad nothing failed: there is simply no data, and the note says so.
  if (quakes.kind === "outside") return ""
  if (quakes.kind !== "data" && warnings.kind !== "data")
    return "Não deu para buscar os tremores nem os avisos do INMET agora."
  const quake =
    quakes.kind !== "data"
      ? "Não deu para buscar os tremores agora"
      : shown.quakes.length
        ? `${plural(shown.quakes.length, "tremor", "tremores")} em 12 meses`
        : incomplete(quakes)
          ? "Não dá para saber se houve tremor"
          : "Nenhum tremor em 12 meses"
  const warning =
    warnings.kind !== "data"
      ? "não deu para buscar os avisos do INMET agora"
      : shown.warnings.length
        ? plural(shown.warnings.length, "aviso do INMET", "avisos do INMET")
        : incomplete(warnings)
          ? "não dá para saber se há aviso do INMET"
          : "nenhum aviso do INMET"
  const plain = !incomplete(quakes) && !incomplete(warnings)
  return plain
    ? `${quake} e ${warning}.`
    : `${quake}. ${warning[0].toUpperCase()}${warning.slice(1)}.`
}

export interface Note {
  text: string
  warning: boolean
}

/** The age of the fire data is always on the screen. */
export function notes(feed: Feed<Fire> | undefined, now = new Date()): Note[] {
  if (!feed) return []
  if (feed.kind === "offline")
    return [
      {
        text: "O Vigia não respondeu. Isso não quer dizer que não há fogo.",
        warning: true,
      },
    ]
  if (feed.kind === "limited")
    return [{ text: "Espere um minuto e tente de novo.", warning: true }]
  if (feed.kind === "outside")
    return [{ text: "O Vigia só tem dado do Brasil.", warning: true }]
  if (feed.kind !== "data")
    return [
      {
        text: "O INPE está fora do ar e não há dado guardado. Isso não quer dizer que não há fogo.",
        warning: true,
      },
    ]
  const { source } = feed
  const at = source.data_as_of
  const list: Note[] = []
  if (source.status === "stale" && at) {
    list.push({
      text: `Dado de fogo atrasado, das ${clock(at)}. O INPE não atualiza há ${duration(source.age_seconds ?? 0)}.`,
      warning: true,
    })
  } else if (at) {
    list.push({
      text: `Focos das últimas 48 horas, do INPE. Dado mais recente ${dayLabel(at, now)}, às ${clock(at)}.`,
      warning: false,
    })
  }
  if (partial(source))
    list.push({
      text: "Dado incompleto: pode haver focos que não aparecem aqui.",
      warning: true,
    })
  return list
}

const FEEDS = {
  quake: {
    down: "Não deu para buscar os tremores agora.",
    partial:
      "Dado de tremor incompleto. Pode haver tremores que não aparecem aqui.",
    stale: "Lista de tremores atrasada",
    newer: "Pode haver tremores novos.",
  },
  warning: {
    down: "Não deu para buscar os avisos do INMET agora.",
    partial:
      "Dado de aviso incompleto. Pode haver avisos que não aparecem aqui.",
    stale: "Lista de avisos atrasada",
    newer: "Pode haver avisos novos.",
  },
}

/** A warning about quake or weather data that is missing, old or incomplete. */
export function feedNote(
  feed: Feed<unknown>,
  kind: keyof typeof FEEDS
): string | undefined {
  const text = FEEDS[kind]
  if (feed.kind !== "data") return text.down
  const { source } = feed
  const parts: string[] = []
  if (source.status === "stale" && source.data_as_of)
    parts.push(
      `${text.stale}, de ${date(source.data_as_of)} às ${clock(source.data_as_of)}. ${text.newer}`
    )
  if (partial(source)) parts.push(text.partial)
  return parts.length ? parts.join(" ") : undefined
}

export const side = (degrees: number) => sideName(degrees)

export function warningLevel(warning: Warning): string {
  if (warning.level === "great_danger") return "Grande perigo, nível 3 de 3"
  if (warning.level === "danger") return "Perigo, nível 2 de 3"
  if (warning.level === "potential_danger")
    return "Perigo potencial, nível 1 de 3"
  return warning.severity
}

export function warningTime(warning: Warning): string {
  const end = `${date(warning.ends_at)}, ${clock(warning.ends_at)}`
  return warning.in_force
    ? `Agora, até ${end}`
    : `De ${date(warning.starts_at)}, ${clock(warning.starts_at)} até ${end}`
}

/** Outer rings of the warning area. */
export function warningRings(warning: Warning): Ring[] {
  const { area } = warning
  const polygons =
    area.type === "Polygon" ? [area.coordinates] : area.coordinates
  return polygons.map((p) => p[0] as Ring)
}

export type Selected =
  | { kind: "fire"; fire: Seen<Fire> }
  | { kind: "quake"; quake: Seen<Quake> }
  | { kind: "weather"; warning: Warning }

/** Which row opened the detail, to give it the focus back. */
export const rowId = (selected: Selected) =>
  selected.kind === "weather"
    ? `weather-${selected.warning.id}`
    : selected.kind === "quake"
      ? `quake-${selected.quake.item.id}`
      : `fire-${selected.fire.item.latitude},${selected.fire.item.longitude},${selected.fire.item.detected_at},${selected.fire.item.satellite}`
