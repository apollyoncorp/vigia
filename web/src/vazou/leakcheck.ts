/**
 * The second source, through our own server. It gets a code made from the
 * address, never the address itself.
 */
import { PRIVATE } from "@/vazou/http"

export const LEAKS_URL = `${import.meta.env.VITE_API_URL ?? ""}/v1/leaks/email`

export interface Leak {
  name: string
  /** YYYY-MM */
  date: string | null
  /** null: not known whether passwords were in it. */
  password_listed: boolean | null
  ids: { xposedornot: string | null; hibp: string | null }
}

export type LeakResult =
  | {
      kind: "answer"
      leaks: Leak[]
      /** Breaches whose site cannot be named. */
      unnamed: number
      /** Kinds of data of all the breaches together. */
      categories: string[]
    }
  | { kind: "limited" }
  | { kind: "error" }

/** SHA-256 of the address in lower case, first 24 hex characters. */
export async function emailCode(email: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(email.trim().toLowerCase())
  )
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")
  )
    .join("")
    .slice(0, 24)
}

export async function lookUpLeaks(
  email: string,
  fetcher: typeof fetch = fetch
): Promise<LeakResult> {
  try {
    const response = await fetcher(LEAKS_URL, {
      ...PRIVATE,
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email_hash: await emailCode(email) }),
    })
    const body = (await response.json().catch(() => null)) as {
      leaks?: Leak[]
      unnamed?: { count: number }
      data_types?: string[]
      error?: { code: string }
    } | null
    if (
      response.status === 429 ||
      body?.error?.code === "busy" ||
      body?.error?.code === "source_limited"
    )
      return { kind: "limited" }
    // An answer in another shape must not pass for "nothing found".
    if (!response.ok || !Array.isArray(body?.leaks) || !body.unnamed)
      return { kind: "error" }
    return {
      kind: "answer",
      leaks: body.leaks,
      unnamed: body.unnamed.count,
      categories: body.data_types ?? [],
    }
  } catch {
    return { kind: "error" }
  }
}
