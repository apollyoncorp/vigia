import { useEffect, useState } from "react"

import { Footer, Header, NavButton } from "@/components/frame"
import { Skeleton } from "@/components/ui/skeleton"
import { Toaster } from "@/components/ui/sonner"
import { ApiPage } from "@/vigia/api-page"
import { useMapBase } from "@/vigia/map-data"
import { MapPage, type Search } from "@/vigia/map-page"
import { fromCity } from "@/vigia/model"
import type { Layers } from "@/vigia/map/types"
import { SourcesPage } from "@/vigia/sources-page"

const PAGES = [
  ["/", "Mapa"],
  ["/api", "API"],
  ["/fontes", "Fontes"],
] as const

/** The city the page opens on. */
const FIRST = ["Barretos", "SP"]

function useRoute() {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const change = () => setPath(window.location.pathname)
    window.addEventListener("popstate", change)
    return () => window.removeEventListener("popstate", change)
  }, [])
  const go = (to: string) => {
    window.history.pushState(null, "", to)
    setPath(to)
    window.scrollTo(0, 0)
  }
  return [path, go] as const
}

export function App() {
  const [path, go] = useRoute()
  const { base, failed } = useMapBase()
  const [search, setSearch] = useState<Search>()
  const [layers, setLayers] = useState<Layers>({
    fire: true,
    weather: true,
    quake: true,
  })

  const first = base?.cities.find(
    (c) => c.name === FIRST[0] && c.state === FIRST[1]
  )
  const current = search ?? (first && { place: fromCity(first), radius: 100 })
  const page = path === "/api" || path === "/fontes" ? path : "/"
  useEffect(() => {
    const name = PAGES.find(([to]) => to === page)?.[1]
    document.title = page === "/" ? "Vigia" : `${name}, Vigia`
  }, [page])

  return (
    <>
      <Header name="Vigia">
        {PAGES.map(([to, label]) => (
          <NavButton key={to} asChild>
            <a
              href={to}
              aria-current={page === to ? "page" : undefined}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return
                event.preventDefault()
                go(to)
              }}
            >
              {label}
            </a>
          </NavButton>
        ))}
      </Header>
      {page === "/fontes" ? (
        <SourcesPage />
      ) : failed ? (
        <main className="grid gap-2 p-5">
          <h1 className="text-answer">Não deu para abrir o mapa</h1>
          <p>Recarregue a página.</p>
        </main>
      ) : !base || !current ? (
        <main className="grid gap-4 p-5" aria-busy="true">
          <Skeleton className="h-12" />
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-96" />
        </main>
      ) : page === "/api" ? (
        <ApiPage {...current} />
      ) : (
        <MapPage
          {...current}
          cities={base.cities}
          states={base.states}
          layers={layers}
          onLayers={setLayers}
          onSearch={setSearch}
          onApi={() => go("/api")}
        />
      )}
      <Footer
        lines={[
          "Dados do INPE, do INMET e da USP",
          "Não é sistema de emergência: ligue 193 ou 199",
          "Ferramenta aberta da Apollyon",
        ]}
      />
      <Toaster position="bottom-center" />
    </>
  )
}
