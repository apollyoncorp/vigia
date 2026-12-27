/** The map arrives after the panel: it is the heavy part of the page. */
import { lazy, Suspense } from "react"

import { Skeleton } from "@/components/ui/skeleton"
import type { MapProps } from "@/vigia/map/types"

const LiveMap = lazy(() =>
  import("@/vigia/map/live-map").catch(() => ({ default: Unavailable }))
)

function Unavailable() {
  return (
    <p className="grid size-full place-content-center p-6 text-center">
      O mapa não carregou. Recarregue a página.
    </p>
  )
}

export function MapView(props: MapProps) {
  return (
    <Suspense fallback={<Skeleton className="size-full" />}>
      <LiveMap {...props} />
    </Suspense>
  )
}
