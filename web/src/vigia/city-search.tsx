import { useMemo, useState } from "react"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { Label } from "@/components/ui/label"
import { cityLabel, searchCities, type City } from "@/lib/geo"

interface Props {
  cities: City[]
  /** The city searched, or null when the point came from the map. */
  city: City | null
  onCity: (city: City) => void
}

export function CitySearch({ cities, city, onCity }: Props) {
  const current = city ? cityLabel(city) : ""
  const [text, setText] = useState(current)
  const [shown, setShown] = useState(current)
  // The map and the location button change the city from outside.
  if (shown !== current) {
    setShown(current)
    setText(current)
  }
  const results = useMemo(
    () => (text === current ? [] : searchCities(cities, text)),
    [cities, text, current]
  )

  return (
    <div className="grid gap-1.5">
      <Label htmlFor="city">Cidade</Label>
      <Combobox
        items={cities}
        filteredItems={results}
        autoHighlight
        value={city}
        inputValue={text}
        onInputValueChange={(value) => setText(value)}
        onValueChange={(value) => {
          if (value) onCity(value)
        }}
        onOpenChange={(open) => {
          if (!open) setText(current)
        }}
        itemToStringLabel={cityLabel}
      >
        <ComboboxInput
          id="city"
          className="h-12 w-full"
          showTrigger={false}
          placeholder="Digite uma cidade"
          autoComplete="off"
          onFocus={(event) => event.target.select()}
        />
        {text.trim() && text !== current && (
          <ComboboxContent>
            <ComboboxEmpty>Nenhuma cidade com esse nome</ComboboxEmpty>
            <ComboboxList>
              {(item: City) => (
                <ComboboxItem
                  key={cityLabel(item)}
                  value={item}
                  className="min-h-11"
                >
                  {cityLabel(item)}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        )}
      </Combobox>
    </div>
  )
}
