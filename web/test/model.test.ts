import { describe, expect, it } from "vitest"

import { fetchFeed, type Feed, type Fire, type Source } from "@/vigia/api"
import { countLabel, notes, otherKinds, title } from "@/vigia/model"
import { toCity } from "@/lib/geo"

const place = {
  city: toCity(["Barretos", "SP", -48.57, -20.55]),
  lat: -20.55,
  lon: -48.57,
  free: false,
}

const source = (status: Source["status"]): Source => ({
  id: "inpe",
  name: "INPE",
  url: "",
  fetched_at: "2026-12-26T18:00:00Z",
  data_as_of: "2026-12-26T18:00:00Z",
  age_seconds: 100,
  status,
})

const feed = <T>(status: Source["status"]): Feed<T> => ({
  kind: "data",
  items: [],
  total: 0,
  source: source(status),
})

describe("zero is only said when it is known", () => {
  it("says none only for complete and recent data", () => {
    expect(title(feed<Fire>("ok"), 0, place, 100)).toBe(
      "Nenhum foco de calor a até 100\u00a0km de Barretos"
    )
    for (const status of ["partial", "stale"] as const) {
      expect(title(feed<Fire>(status), 0, place, 100)).toBe(
        "Não dá para saber se há fogo a menos de 100\u00a0km de Barretos"
      )
      expect(countLabel(feed(status), 0)).toBe("?")
    }
  })
  it("never counts when there is no data", () => {
    const down: Feed<Fire> = { kind: "unavailable" }
    expect(title(down, 0, place, 100)).toBe("Sem dado de fogo agora")
    expect(countLabel(down, 0)).toBe("?")
    expect(notes(down)[0].text).toContain("não quer dizer que não há fogo")
  })
  it("says it for tremors and warnings too", () => {
    const text = otherKinds(
      { fires: feed("ok"), quakes: feed("partial"), warnings: feed("stale") },
      { fires: [], quakes: [], warnings: [] }
    )
    expect(text).not.toMatch(/Nenhum/i)
  })
})

describe("API answers", () => {
  const answer = (status: number, body: unknown) => () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }))

  it("maps each failure to its own state", async () => {
    const kind = async (status: number, body: unknown = {}) =>
      (await fetchFeed("/v1/fires", {}, { fetcher: answer(status, body) })).kind
    expect(await kind(404)).toBe("missing")
    expect(await kind(429)).toBe("limited")
    expect(await kind(400)).toBe("offline")
    expect(await kind(502)).toBe("offline")
    expect(
      await kind(503, { meta: { sources: [source("unavailable")] } })
    ).toBe("unavailable")
    expect(await kind(503, "proxy")).toBe("offline")
  })
  it("asks for more pages while told to", async () => {
    let calls = 0
    const fetcher = () => {
      calls++
      return answer(200, {
        data: [{}],
        pagination: { total: 3, limit: 1, offset: 0 },
        meta: { sources: [source("ok")] },
      })()
    }
    const result = await fetchFeed(
      "/v1/fires",
      {},
      { fetcher, more: () => true }
    )
    expect(calls).toBe(3)
    expect(result.kind === "data" && result.items.length).toBe(3)
  })
})
