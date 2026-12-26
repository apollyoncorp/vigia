/** Everything on screen is in Brasília time. */
const ZONE = "America/Sao_Paulo"

export const number = (value: number) => value.toLocaleString("pt-BR")

export const plural = (n: number, one: string, many: string) =>
  `${number(n)} ${n === 1 ? one : many}`

function parts(date: Date) {
  const list = new Intl.DateTimeFormat("pt-BR", {
    timeZone: ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    list.find((p) => p.type === type)?.value ?? ""
  return {
    day: get("day"),
    month: get("month"),
    year: get("year"),
    hour: get("hour"),
    minute: get("minute"),
  }
}

export function clock(iso: string): string {
  const p = parts(new Date(iso))
  return `${p.hour}h${p.minute}`
}

export function date(iso: string): string {
  const p = parts(new Date(iso))
  return `${p.day}/${p.month}/${p.year}`
}

export const dateTime = (iso: string) => `${date(iso)}, ${clock(iso)}`

/** "de hoje", "de ontem", "de 24/12". */
export function dayLabel(iso: string, now = new Date()): string {
  const day = date(iso)
  if (day === date(now.toISOString())) return "de hoje"
  const yesterday = date(new Date(now.getTime() - 86_400_000).toISOString())
  return day === yesterday ? "de ontem" : `de ${day.slice(0, 5)}`
}

/** "15h40 de hoje". */
export const when = (iso: string, now = new Date()) =>
  `${clock(iso)} ${dayLabel(iso, now)}`

export function duration(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours >= 48) return `${Math.floor(hours / 24)} dias`
  return `${hours}h${String(minutes % 60).padStart(2, "0")}`
}

export function monthYear(iso: string): string {
  const text = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(iso))
  return text[0].toUpperCase() + text.slice(1)
}

export const capitalize = (text: string) =>
  text ? text[0].toUpperCase() + text.slice(1) : text
