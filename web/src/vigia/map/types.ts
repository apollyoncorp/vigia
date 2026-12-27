import type { City } from "@/lib/geo"
import type { Fire, Quake, Warning } from "@/vigia/api"
import type { Shape } from "@/vigia/map-data"
import type { Place, Selected } from "@/vigia/model"

export interface Layers {
  fire: boolean
  weather: boolean
  quake: boolean
}

export interface MapProps {
  brazil: boolean
  place: Place
  radius: number
  cities: City[]
  states: Record<string, Shape[]>
  fires: Fire[]
  quakes: Quake[]
  warnings: Warning[]
  layers: Layers
  selected?: Selected
  /** Short lines the map has to say about its own data. */
  notes: string[]
  onSelect: (selected: Selected) => void
  onPoint: (lat: number, lon: number) => void
  onBrazil: () => void
  onHome: () => void
}
