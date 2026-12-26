import { clock, date, when } from "@/lib/format"
import type { Feed } from "@/vigia/api"
import { Mark, type Kind } from "@/vigia/marks"
import { useSources } from "@/vigia/use-data"

const SOURCES: {
  id: "inpe" | "inmet" | "usp"
  kind: Kind
  name: string
  what: string
  how: string
}[] = [
  {
    id: "inpe",
    kind: "fire",
    name: "INPE",
    what: "Focos de calor vistos por satélite no Brasil inteiro, com município, bioma e intensidade.",
    how: "Programa Queimadas. Arquivo novo a cada 10 minutos. Um mesmo fogo pode aparecer mais de uma vez, uma por satélite.",
  },
  {
    id: "inmet",
    kind: "weather",
    name: "INMET",
    what: "Avisos oficiais de tempestade, granizo, chuva intensa, onda de calor e baixa umidade.",
    how: "Aviso é previsão de risco, não registro do que já aconteceu.",
  },
  {
    id: "usp",
    kind: "quake",
    name: "USP",
    what: "Tremores registrados no Brasil, inclusive os pequenos que os serviços de fora não listam.",
    how: "Centro de Sismologia da USP.",
  },
]

/** Three shapes, so the state does not depend on color. */
const DOTS = {
  ok: "bg-foreground",
  late: "bg-foreground/50 ring-2 ring-foreground",
  down: "ring-2 ring-foreground",
}

function status(feed: Feed<unknown> | undefined): {
  dot?: keyof typeof DOTS
  label: string
  detail: string
} {
  if (!feed) return { label: "Verificando", detail: "" }
  if (feed.kind === "missing")
    return { dot: "down", label: "Ainda sem dado", detail: "" }
  if (feed.kind === "unavailable")
    return { dot: "down", label: "Fora do ar", detail: "Sem dado guardado" }
  if (feed.kind !== "data")
    return { dot: "down", label: "Sem resposta", detail: "" }
  const { source, total } = feed
  const at = source.data_as_of
  const last = at
    ? `Último dado: ${date(at) === date(new Date().toISOString()) ? clock(at) : when(at)}`
    : ""
  const detail =
    source.id === "inpe" || !total || !last
      ? last
      : `${last}. ${total} no total`
  if (source.status === "stale")
    return { dot: "late", label: "Atrasada", detail }
  if (source.status === "partial" || source.warning)
    return { dot: "late", label: "Incompleta", detail }
  return { dot: "ok", label: "Em dia", detail }
}

export function SourcesPage() {
  const data = useSources()
  return (
    <main className="mx-auto grid w-full max-w-5xl gap-7 px-5 pt-10 pb-14">
      <h1 className="page-title">De onde vem o dado</h1>
      <p className="max-w-prose text-lg">
        O Vigia consulta as fontes sozinho e guarda a resposta. Quando uma fonte
        cai, você vê a idade do último dado em vez de um mapa vazio.
      </p>
      <div>
        {SOURCES.map((source) => {
          const s = status(data?.[source.id])
          return (
            <section
              key={source.id}
              className="grid gap-x-7 gap-y-1.5 border-t border-line-strong py-5 wide:grid-cols-4"
            >
              <h2 className="flex items-center gap-2.5 self-start text-2xl">
                <Mark kind={source.kind} />
                {source.name}
              </h2>
              <div className="wide:col-span-2">
                <p>{source.what}</p>
                <p className="text-sm text-muted-foreground">{source.how}</p>
              </div>
              <div>
                <p className="flex items-center gap-2 font-semibold">
                  {s.dot && (
                    <span
                      aria-hidden="true"
                      className={`size-2.5 rounded-full ${DOTS[s.dot]}`}
                    />
                  )}
                  {s.label}
                </p>
                <p className="text-sm text-muted-foreground">{s.detail}</p>
              </div>
            </section>
          )
        })}
      </div>
    </main>
  )
}
