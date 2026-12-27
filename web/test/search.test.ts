import { beforeEach, describe, expect, it } from "vitest"

import {
  readBreaches,
  resetBreachList,
  type Breach,
  type EmailResult,
} from "@/vazou/breaches"
import { emailCode, type Leak, type LeakResult } from "@/vazou/leakcheck"
import { merge, search } from "@/vazou/search"

beforeEach(resetBreachList)

const breach = (name: string, extra: Partial<Breach> = {}): Breach => ({
  name,
  date: "2026-08-01",
  password: null,
  data: ["Email addresses"],
  ...extra,
})

const leak = (
  name: string,
  id: string | null,
  password_listed: boolean | null = false
): Leak => ({
  name,
  date: "2026-08",
  password_listed,
  ids: { xposedornot: id, hibp: null },
})

const answer = (leaks: Leak[], unnamed = 0): LeakResult => ({
  kind: "answer",
  leaks,
  unnamed,
  categories: ["email"],
})

const found = (...breaches: Breach[]): EmailResult => ({
  kind: "found",
  breaches,
})

describe("one list out of two sources", () => {
  it("shows each site once, with the fuller record", () => {
    const { sites, unnamed } = merge(
      found(breach("Carhartt"), breach("SplitVPN")),
      answer(
        [
          leak("Carhartt.com", "Carhartt", true),
          leak("SplitVPN", null),
          leak("Other.com", null, null),
        ],
        2
      )
    )
    expect(sites.map((s) => s.name).sort()).toEqual([
      "Carhartt",
      "Other.com",
      "SplitVPN",
    ])
    const byName = Object.fromEntries(sites.map((s) => [s.name, s]))
    expect(byName.Carhartt.password).toBe("unknown")
    expect(byName.Carhartt.data).toEqual(["Email addresses"])
    expect(byName.SplitVPN.password).toBe("no")
    expect(byName["Other.com"].password).toBe("maybe")
    expect(unnamed).toBe(2)
  })

  it("keeps what one source found when the other fails", () => {
    const result = merge(found(breach("Carhartt")), { kind: "error" })
    expect(result.sites).toHaveLength(1)
    expect(result.failed).toEqual([{ source: "LeakCheck", reason: "error" }])
    const other = merge({ kind: "limited" }, answer([leak("A.com", null)]))
    expect(other.sites).toHaveLength(1)
    expect(other.failed[0].source).toBe("XposedOrNot")
  })

  it("never calls it clean when both fail", () => {
    const result = merge({ kind: "error" }, { kind: "limited" })
    expect(result.failed).toHaveLength(2)
  })

  it("hides the two sites no list marks as sensitive", () => {
    const listed = ["MyVidster", "Knuddels", "NIUS", "Genius", "Carhartt"].map(
      (breachID) => ({
        breachID,
        sensitive: false,
        breachedDate: "2020-01-01",
      })
    )
    const details = [
      ["MyVidster", "myvidster.com"],
      ["Knuddels", ""],
      ["NIUS", "nius.de"],
      ["Genius", "genius.com"],
      ["Carhartt", "carhartt.com"],
    ].map(([name, domain]) => ({
      breach: name,
      domain,
      searchable: "Yes",
      xposed_data: "Email addresses",
      xposed_date: "2020",
      password_risk: "unknown",
    }))
    expect(
      readBreaches(details, listed)
        .map((b) => b.name)
        .sort()
    ).toEqual(["Carhartt", "Genius"])
    const merged = merge(
      { kind: "clean" },
      answer([leak("MyVidster.com", null)])
    )
    expect(merged.sites).toEqual([])
  })
})

describe("order of the list", () => {
  it("puts leaked passwords first, the newest first inside each group", () => {
    const { sites } = merge(
      found(
        breach("Hashed", { password: "hardtocrack", date: "2026-09-01" }),
        breach("Recent", { date: "2026-12-01" }),
        breach("Plain", { password: "plaintext", date: "2015-01-01" }),
        breach("Old", { date: "2020-01-01" })
      ),
      answer([leak("Who.com", null, null), leak("Some.com", null, true)])
    )
    expect(sites.map((s) => s.name)).toEqual([
      "Plain",
      "Some.com",
      "Hashed",
      "Who.com",
      "Recent",
      "Old",
    ])
  })
})

describe("what leaves the browser", () => {
  it("sends the address to one source and only a code to our server", async () => {
    const calls: [string, RequestInit][] = []
    const fetcher = ((url: string, init: RequestInit) => {
      calls.push([url, init])
      return Promise.resolve(
        new Response(
          JSON.stringify(
            url.includes("/v1/leaks")
              ? { leaks: [], unnamed: { count: 0 }, data_types: [] }
              : { ExposedBreaches: null }
          )
        )
      )
    }) as typeof fetch
    const result = await search(" Someone@Example.com ", fetcher)
    expect(result).toMatchObject({ sites: [], unnamed: 0, failed: [] })
    const ours = calls.find(([url]) => url.includes("/v1/leaks"))!
    expect(ours[0]).toBe("/v1/leaks/email")
    expect(ours[1].method).toBe("POST")
    expect(JSON.parse(String(ours[1].body))).toEqual({
      email_hash: await emailCode("someone@example.com"),
    })
    expect(String(ours[1].body)).not.toContain("@")
    expect(await emailCode("test@example.com")).toBe("973dfe463ec85785f5f95af5")
  })
})

describe("trying again", () => {
  it("asks only the source that failed", async () => {
    let oursUp = false
    const urls: string[] = []
    const fetcher = ((url: string) => {
      urls.push(url)
      if (url.includes("/v1/leaks"))
        return Promise.resolve(
          oursUp
            ? new Response(JSON.stringify({ leaks: [], unnamed: { count: 0 } }))
            : new Response("{}", { status: 503 })
        )
      return Promise.resolve(
        new Response(JSON.stringify({ ExposedBreaches: null }))
      )
    }) as typeof fetch
    const first = await search("a@example.com", fetcher)
    expect(first.failed).toHaveLength(1)
    oursUp = true
    urls.length = 0
    const second = await search("a@example.com", fetcher, first.asked)
    expect(second.failed).toEqual([])
    expect(urls).toEqual(["/v1/leaks/email"])
  })
})
