/**
 * Have I Been Pwned, Pwned Passwords. Only the first 5 characters of the SHA-1
 * of the password leave the browser; the comparison happens here.
 */
import { PRIVATE } from "@/vazou/http"

export async function sha1(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-1",
    new TextEncoder().encode(text)
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()
}

/** Lines are "SUFFIX:COUNT". Padding lines come with count 0 and are dropped. */
export function countIn(range: string, suffix: string): number {
  for (const line of range.split("\n")) {
    const [found, count] = line.trim().split(":")
    if (found === suffix) return Number(count) || 0
  }
  return 0
}

export type PasswordResult =
  | { kind: "found"; times: number }
  | { kind: "clean" }
  | { kind: "limited" }
  | { kind: "error" }

export async function lookUpPassword(
  password: string,
  fetcher: typeof fetch = fetch
): Promise<PasswordResult> {
  try {
    const hash = await sha1(password)
    const response = await fetcher(
      `https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`,
      { ...PRIVATE, headers: { "Add-Padding": "true" } }
    )
    if (response.status === 429) return { kind: "limited" }
    if (!response.ok) return { kind: "error" }
    const times = countIn(await response.text(), hash.slice(5))
    return times ? { kind: "found", times } : { kind: "clean" }
  } catch {
    return { kind: "error" }
  }
}
