/** Both sources at once, and one list out of the two. */
import {
  alsoSensitive,
  lookUpEmail,
  type Breach,
  type EmailResult,
  type PasswordRisk,
} from "@/vazou/breaches"
import { lookUpLeaks, type Leak, type LeakResult } from "@/vazou/leakcheck"

/** How the password was stored, or "no" it did not leak, or nobody knows. */
export type Password = PasswordRisk | "no" | "maybe"

export interface Site {
  name: string
  date: string | null
  password: Password
  /** Empty when the source that knows the site does not say. */
  data: string[]
}

export interface Failure {
  source: "XposedOrNot" | "LeakCheck"
  reason: "limited" | "error"
}

export interface Search {
  sites: Site[]
  unnamed: number
  categories: string[]
  failed: Failure[]
  /** What each source said, so that trying again only asks the one that failed. */
  asked?: { address: string; email: EmailResult; leaks: LeakResult }
}

const plain = (name: string) =>
  name
    .toLowerCase()
    .replace(/\.[a-z]{2,4}(\.[a-z]{2})?$/, "")
    .replace(/[^a-z0-9]/g, "")

const year = (date: string | null) => Number(date?.slice(0, 4)) || undefined

/** The same incident: by the id the server gives, or by name and year. */
function sameAs(leak: Leak, breach: Breach): boolean {
  if (leak.ids.xposedornot) return leak.ids.xposedornot === breach.name
  const [a, b] = [year(leak.date), year(breach.date)]
  return (
    plain(leak.name) === plain(breach.name) &&
    (a === undefined || b === undefined || Math.abs(a - b) <= 1)
  )
}

/** Leaked passwords first, the worst kept on top; then unknown; then none. */
const ORDER: Password[] = [
  "plaintext",
  "easytocrack",
  "unknown",
  "hardtocrack",
  "maybe",
  "no",
]

export function merge(email: EmailResult, leaks: LeakResult): Search {
  const breaches = email.kind === "found" ? email.breaches : []
  const found =
    leaks.kind === "answer"
      ? leaks.leaks.filter((l) => !alsoSensitive(l.name))
      : []

  const sites: Site[] = breaches.map((breach) => {
    const listed = found.some(
      (l) => sameAs(l, breach) && l.password_listed === true
    )
    return {
      name: breach.name,
      date: breach.date,
      password: breach.password ?? (listed ? "unknown" : "no"),
      data: breach.data,
    }
  })

  const added = new Set<string>()
  for (const leak of found) {
    if (breaches.some((b) => sameAs(leak, b))) continue
    const key = leak.ids.xposedornot ?? `${plain(leak.name)} ${leak.date}`
    if (added.has(key)) continue
    added.add(key)
    sites.push({
      name: leak.name,
      date: leak.date,
      password:
        leak.password_listed === null
          ? "maybe"
          : leak.password_listed
            ? "unknown"
            : "no",
      data: [],
    })
  }

  const failed: Failure[] = []
  if (email.kind === "limited" || email.kind === "error")
    failed.push({ source: "XposedOrNot", reason: email.kind })
  if (leaks.kind !== "answer")
    failed.push({ source: "LeakCheck", reason: leaks.kind })

  return {
    sites: sites.sort(
      (a, b) =>
        ORDER.indexOf(a.password) - ORDER.indexOf(b.password) ||
        (b.date ?? "").localeCompare(a.date ?? "") ||
        a.name.localeCompare(b.name)
    ),
    unnamed: leaks.kind === "answer" ? leaks.unnamed : 0,
    categories: leaks.kind === "answer" ? leaks.categories : [],
    failed,
  }
}

export async function search(
  email: string,
  fetcher: typeof fetch = fetch,
  previous?: Search["asked"]
): Promise<Search> {
  const kept = previous?.address === email ? previous : undefined
  const [a, b] = await Promise.all([
    kept && (kept.email.kind === "found" || kept.email.kind === "clean")
      ? kept.email
      : lookUpEmail(email, fetcher),
    kept?.leaks.kind === "answer" ? kept.leaks : lookUpLeaks(email, fetcher),
  ])
  return { ...merge(a, b), asked: { address: email, email: a, leaks: b } }
}
