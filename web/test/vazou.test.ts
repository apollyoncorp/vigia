import { beforeEach, describe, expect, it } from "vitest"

import { lookUpEmail, readBreaches, resetBreachList } from "@/vazou/breaches"
import { countIn, lookUpPassword, sha1 } from "@/vazou/passwords"

const detail = (breach: string, searchable = "Yes") => ({
  breach,
  searchable,
  xposed_data: "Email addresses;Passwords",
  xposed_date: "2020",
  password_risk: "plaintext",
})
const listed = (breachID: string, sensitive = false) => ({
  breachID,
  sensitive,
  breachedDate: "2020-03-01T00:00:00+00:00",
})

const serve = (analytics: unknown, list: unknown) =>
  ((url: string) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          url.includes("breach-analytics")
            ? analytics
            : { exposedBreaches: list }
        )
      )
    )) as typeof fetch

beforeEach(resetBreachList)

describe("breaches", () => {
  it("never shows a sensitive, unsearchable or unlisted breach", () => {
    const shown = readBreaches(
      [detail("A"), detail("B"), detail("C", "No"), detail("D")],
      [listed("A"), listed("B", true), listed("C")]
    )
    expect(shown.map((b) => b.name)).toEqual(["A"])
  })
  it("does not call it clean when something could not be checked", async () => {
    const result = await lookUpEmail(
      "a@example.com",
      serve({ ExposedBreaches: { breaches_details: [detail("New")] } }, [])
    )
    expect(result.kind).toBe("error")
  })
  it("treats an unknown answer as an error, not as clean", async () => {
    expect((await lookUpEmail("a@example.com", serve({}, []))).kind).toBe(
      "error"
    )
    expect(
      (await lookUpEmail("a@example.com", serve({ ExposedBreaches: null }, [])))
        .kind
    ).toBe("clean")
  })
})

describe("passwords", () => {
  it("drops padding lines", () => {
    expect(countIn("AAA:0\r\nBBB:12", "AAA")).toBe(0)
    expect(countIn("AAA:0\r\nBBB:12", "BBB")).toBe(12)
  })
  it("sends five characters of the hash and nothing else", async () => {
    const hash = await sha1("123456")
    expect(hash).toBe("7C4A8D09CA3762AF61E59520943DC26494F8941B")
    let url = ""
    let init: RequestInit = {}
    await lookUpPassword("123456", ((u: string, i: RequestInit) => {
      url = u
      init = i
      return Promise.resolve(new Response(`${hash.slice(5)}:7`))
    }) as typeof fetch)
    expect(url).toBe("https://api.pwnedpasswords.com/range/7C4A8")
    expect(init.body).toBeUndefined()
    expect(init.headers).toEqual({ "Add-Padding": "true" })
  })
})
