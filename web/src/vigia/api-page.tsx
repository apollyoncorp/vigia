import { useEffect, useState } from "react"
import { CopyIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { API_URL } from "@/vigia/api"
import { placeName } from "@/vigia/model"
import type { Search } from "@/vigia/map-page"
import { copy } from "@/vigia/copy"
import { useEndpoints } from "@/vigia/use-data"

const ENDPOINTS = [
  [
    "/v1/nearby",
    "check_location",
    "Fogo, tremor e aviso em volta de um ponto ou cidade",
  ],
  ["/v1/fires", "search_fires", "Focos por estado, cidade ou raio, até 48 h"],
  [
    "/v1/fires/summary",
    "summarize_fires",
    "Contagem por estado, cidade, bioma ou satélite",
  ],
  ["/v1/earthquakes", "search_earthquakes", "Tremores dos últimos 12 meses"],
  [
    "/v1/warnings",
    "get_weather_warnings",
    "Avisos do INMET, com filtro de granizo",
  ],
  ["/v1/status", "get_data_status", "Idade e saúde de cada fonte"],
]

/** The address other people use. Without one, the address of this page. */
const PUBLIC_API =
  import.meta.env.VITE_PUBLIC_API_URL || API_URL || window.location.origin

export function ApiPage({ place, radius }: Search) {
  const [mode, setMode] = useState("http")
  const [answer, setAnswer] = useState<{ url: string; text: string }>()
  const paths = useEndpoints()
  const path = paths?.includes("/v1/nearby") ? "/v1/nearby" : "/v1/fires"
  const query = `lat=${place.lat}&lon=${place.lon}&radius_km=${radius}`
  const url = `${PUBLIC_API}${path}?${query}`
  // The server only answers MCP on localhost until it is told its public name,
  // so elsewhere the address has to be configured.
  const local = ["localhost", "127.0.0.1"].includes(window.location.hostname)
  const mcpUrl =
    import.meta.env.VITE_MCP_URL ||
    (local && paths?.includes("/v1/nearby") ? `${PUBLIC_API}/mcp` : "")
  const command =
    mode === "http"
      ? `curl "${url}"`
      : mcpUrl && `claude mcp add --transport http vigia ${mcpUrl}`
  const request = paths ? `${API_URL}${path}?${query}&limit=1` : undefined
  const listed = ENDPOINTS.filter(([p]) => !paths?.length || paths.includes(p))

  useEffect(() => {
    if (!request) return
    const abort = new AbortController()
    fetch(request, { signal: abort.signal })
      .then((r) => r.json())
      .then((body) =>
        setAnswer({ url: request, text: JSON.stringify(body, null, 2) })
      )
      .catch(() => {
        if (!abort.signal.aborted)
          setAnswer({
            url: request,
            text: "Não deu para buscar a resposta agora.",
          })
      })
    return () => abort.abort()
  }, [request])

  return (
    <main className="mx-auto grid w-full max-w-5xl gap-7 px-5 pt-10 pb-14">
      <h1 className="page-title">O mesmo dado no seu sistema</h1>
      <p className="max-w-prose text-lg">
        Sem cadastro e sem chave. O exemplo abaixo repete a consulta que você
        fez no mapa: {radius} km em volta {placeName(place)}.
      </p>

      <div className="grid gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            aria-label="Forma de usar"
            value={mode}
            onValueChange={(value) => {
              if (value) setMode(value)
            }}
          >
            {[
              ["http", "HTTP"],
              ["mcp", "MCP para IA"],
            ].map(([value, label]) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className="h-11 px-3.5 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
              >
                {label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {command && (
            <Button className="h-11 px-4" onClick={() => copy(command)}>
              <CopyIcon data-icon="inline-start" />
              Copiar comando
            </Button>
          )}
        </div>
        {command ? (
          <Code>{command}</Code>
        ) : (
          <p>
            O MCP ainda não tem endereço público. Por enquanto, use a API por
            HTTP.
          </p>
        )}
        {mode === "mcp" && command && (
          <p className="text-sm text-muted-foreground">
            Depois pergunte: "tem fogo perto de {place.city.name}?"
          </p>
        )}
      </div>

      <div className="grid gap-2.5">
        <h2 className="text-2xl">Resposta</h2>
        <p className="text-sm text-muted-foreground">
          Resposta real desta consulta, com um item de cada lista.
        </p>
        <Code label="Resposta em JSON">
          {answer && answer.url === request ? answer.text : "Carregando"}
        </Code>
      </div>

      <div className="grid gap-2.5">
        <h2 className="text-2xl">Consultas</h2>
        <Table className="hidden sm:table">
          <TableHeader>
            <TableRow>
              <TableHead>Endereço</TableHead>
              <TableHead>Ferramenta no MCP</TableHead>
              <TableHead>O que devolve</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listed.map(([endpoint, tool, what]) => (
              <TableRow key={endpoint}>
                <TableCell>
                  <code className="font-mono">GET {endpoint}</code>
                </TableCell>
                <TableCell>
                  <code className="font-mono">{tool}</code>
                </TableCell>
                <TableCell className="whitespace-normal">{what}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <ul className="border-t sm:hidden">
          {listed.map(([endpoint, tool, what]) => (
            <li key={endpoint} className="grid gap-1 border-b py-3 text-sm">
              <code className="font-mono break-all">GET {endpoint}</code>
              <span className="text-muted-foreground">
                Ferramenta no MCP:{" "}
                <code className="font-mono break-all">{tool}</code>
              </span>
              <span>{what}</span>
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}

function Code({ children, label }: { children: string; label?: string }) {
  return (
    <pre
      tabIndex={0}
      aria-label={label ?? "Comando"}
      className="max-h-96 overflow-auto rounded-md border bg-surface p-4 font-mono text-sm break-all whitespace-pre-wrap"
    >
      <code>{children}</code>
    </pre>
  )
}
