/** E-mail lookup at XposedOrNot, straight from the browser. */
import { PRIVATE } from "@/vazou/http"

const API = "https://api.xposedornot.com/v1"

/** How the password was stored, in the source's own words. */
export type PasswordRisk =
  "plaintext" | "easytocrack" | "hardtocrack" | "unknown"

export interface Breach {
  name: string
  /** ISO date when the list gives it, otherwise only the year. */
  date: string
  /** null when passwords were not in the breach. */
  password: PasswordRisk | null
  data: string[]
}

export type EmailResult =
  | { kind: "found"; breaches: Breach[] }
  | { kind: "clean" }
  | { kind: "limited" }
  | { kind: "error" }

interface Detail {
  breach: string
  xposed_data: string
  xposed_date: string
  password_risk: string
  searchable: string
  domain?: string
}

export interface ListedBreach {
  breachID: string
  breachedDate: string
  sensitive: boolean
}

/**
 * Kept out although XposedOrNot does not mark them: two adult and dating sites,
 * and the ones Have I Been Pwned marks as sensitive. Compared on 2026-12-26.
 */
const ALSO_SENSITIVE = [
  "myvidster.com",
  "knuddels.de",
  "exactsciences.com",
  "inflatevids.xyz",
  "mckesson.com",
  "nius.de",
  "pctattletale.com",
]

const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "")

/** By the address of the site, or by its name with or without the ending. */
export function alsoSensitive(name: string, domain = ""): boolean {
  const written = letters(name)
  const host = domain.toLowerCase()
  return ALSO_SENSITIVE.some(
    (site) =>
      host === site ||
      host.endsWith(`.${site}`) ||
      written === letters(site) ||
      written === letters(site.split(".")[0])
  )
}

const RISKS: PasswordRisk[] = ["plaintext", "easytocrack", "hardtocrack"]

export function readBreaches(
  details: Detail[],
  listed: ListedBreach[]
): Breach[] {
  const known = new Map(listed.map((b) => [b.breachID, b]))
  return (
    details
      // This page cannot tell whether the person owns the e-mail, so nothing
      // the source marks as sensitive is shown.
      // Unknown to the list means unknown if sensitive: not shown either.
      .filter(
        (d) =>
          d.searchable === "Yes" &&
          known.get(d.breach)?.sensitive === false &&
          !alsoSensitive(d.breach, d.domain)
      )
      .map((d) => {
        const data = d.xposed_data.split(";").filter(Boolean)
        const leaked = data.some((type) => /^passwords/i.test(type))
        const risk = d.password_risk as PasswordRisk
        return {
          name: d.breach,
          date: known.get(d.breach)!.breachedDate || d.xposed_date,
          password: !leaked ? null : RISKS.includes(risk) ? risk : "unknown",
          data,
        }
      })
      .sort(
        (a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)
      )
  )
}

let list: Promise<ListedBreach[]> | undefined

/** The public list says which breaches are sensitive. It carries no e-mail. */
function breachList(fetcher: typeof fetch): Promise<ListedBreach[]> {
  list ??= fetcher(`${API}/breaches`, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    cache: "no-cache",
  })
    .then(async (response) => {
      if (!response.ok) throw new Error(String(response.status))
      const body = (await response.json()) as {
        exposedBreaches: ListedBreach[]
      }
      return body.exposedBreaches
    })
    .catch((error: unknown) => {
      list = undefined
      throw error
    })
  return list
}

export async function lookUpEmail(
  email: string,
  fetcher: typeof fetch = fetch
): Promise<EmailResult> {
  try {
    const response = await fetcher(
      `${API}/breach-analytics?email=${encodeURIComponent(email)}`,
      PRIVATE
    )
    if (response.status === 429) return { kind: "limited" }
    if (response.status === 404) return { kind: "clean" }
    if (!response.ok) return { kind: "error" }
    const body = (await response.json()) as {
      ExposedBreaches?: { breaches_details?: Detail[] } | null
      Error?: string
    }
    if (body.Error === "Not found") return { kind: "clean" }
    // An answer in another shape must not pass for "nothing found".
    if (!("ExposedBreaches" in body)) return { kind: "error" }
    const details = body.ExposedBreaches?.breaches_details ?? []
    if (!details.length) return { kind: "clean" }
    // Without the list, sensitive breaches could slip through: show nothing.
    let listed = await breachList(fetcher)
    const unlisted = () =>
      details.some((d) => !listed.some((b) => b.breachID === d.breach))
    if (unlisted()) {
      // A breach newer than the copy of the list we have.
      list = undefined
      listed = await breachList(fetcher)
    }
    const breaches = readBreaches(details, listed)
    if (breaches.length) return { kind: "found", breaches }
    // Something could not be checked, so "nothing found" would not be true.
    return unlisted() ? { kind: "error" } : { kind: "clean" }
  } catch {
    return { kind: "error" }
  }
}

export function resetBreachList() {
  list = undefined
}
