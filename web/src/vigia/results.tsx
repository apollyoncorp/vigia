import type { ReactNode } from "react"
import { ChevronLeftIcon, CopyIcon, InfoIcon } from "lucide-react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { capitalize, date, dateTime, number, when } from "@/lib/format"
import type { Warning } from "@/vigia/api"
import { copy } from "@/vigia/copy"
import { Mark } from "@/vigia/marks"
import {
  rowId,
  side,
  warningLevel,
  warningTime,
  type Selected,
  type View,
} from "@/vigia/model"
import type { Layers } from "@/vigia/map/types"

function Row({
  selected,
  title,
  aside,
  text,
  onSelect,
}: {
  selected: Selected
  title: string
  aside?: string
  text: string
  onSelect: (selected: Selected) => void
}) {
  return (
    <div role="listitem" className="border-t">
      <Item asChild size="sm" className="items-start px-0">
        <button
          type="button"
          data-row={rowId(selected)}
          onClick={() => onSelect(selected)}
          className="cursor-pointer text-left hover:bg-muted"
        >
          <ItemMedia>
            <Mark kind={selected.kind} />
          </ItemMedia>
          <ItemContent>
            <ItemTitle className="line-clamp-none">{title}</ItemTitle>
            <ItemDescription className="line-clamp-none">
              {text}
            </ItemDescription>
          </ItemContent>
          {aside && <ItemActions className="tabular-nums">{aside}</ItemActions>}
        </button>
      </Item>
    </div>
  )
}

function Section({
  title,
  after,
  children,
}: {
  title: string
  /** Outside the list: it is not one of its items. */
  after?: ReactNode
  children: ReactNode
}) {
  return (
    <section>
      <h2 className="pt-4 pb-2 text-base">{title}</h2>
      <ItemGroup className="gap-0">{children}</ItemGroup>
      {after}
    </section>
  )
}

function More({ left, onClick }: { left: number; onClick: () => void }) {
  return (
    <div className="border-t py-3.5">
      <Button variant="outline" className="h-11 px-4" onClick={onClick}>
        Mostrar mais {Math.min(20, left)}
      </Button>
    </div>
  )
}

export function Notice({
  title,
  children,
}: {
  title?: string
  children: ReactNode
}) {
  return (
    <Alert className="border-line-strong p-3.5">
      <InfoIcon />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription className="text-foreground">
        {children}
      </AlertDescription>
    </Alert>
  )
}

export function ResultList({
  shown,
  layers,
  notes,
  complete,
  more,
  onMore,
  onSelect,
}: {
  shown: View
  layers: Layers
  /** Old, incomplete or missing tremor and warning data. */
  notes: string[]
  /** Every kind switched on answered, with nothing missing. */
  complete: boolean
  more: number
  onMore: (more: number) => void
  onSelect: (selected: Selected) => void
}) {
  const fires = layers.fire ? shown.fires : []
  const warnings = layers.weather ? shown.warnings : []
  const quakes = layers.quake ? shown.quakes : []
  const empty = !fires.length && !warnings.length && !quakes.length
  const allOn = layers.fire && layers.weather && layers.quake

  return (
    <div className="grid gap-3">
      {notes.map((note) => (
        <Notice key={note}>{note}</Notice>
      ))}
      {fires.length > 0 && (
        <Section
          title="Fogo, do mais perto ao mais longe"
          after={
            fires.length > more && (
              <More
                left={fires.length - more}
                onClick={() => onMore(more + 20)}
              />
            )
          }
        >
          {fires.slice(0, more).map((fire) => (
            <Row
              key={rowId({ kind: "fire", fire })}
              selected={{ kind: "fire", fire }}
              title={`${fire.item.municipality.name}/${fire.item.state}`}
              aside={`${number(Math.round(fire.km))} km`}
              text={`${capitalize(side(fire.degrees))}, visto às ${when(fire.item.detected_at)} pelo ${fire.item.satellite}`}
              onSelect={onSelect}
            />
          ))}
        </Section>
      )}
      {warnings.length > 0 && (
        <Section title="Tempo">
          {warnings.map((warning) => (
            <Row
              key={warning.id}
              selected={{ kind: "weather", warning }}
              title={warning.event}
              text={`${warningLevel(warning)}. ${warningTime(warning)}${warning.hail ? ". Cita granizo" : ""}`}
              onSelect={onSelect}
            />
          ))}
        </Section>
      )}
      {quakes.length > 0 && (
        <Section
          title="Tremores em 12 meses"
          after={
            quakes.length > more && (
              <More
                left={quakes.length - more}
                onClick={() => onMore(more + 20)}
              />
            )
          }
        >
          {quakes.slice(0, more).map((quake) => (
            <Row
              key={quake.item.id}
              selected={{ kind: "quake", quake }}
              title={
                quake.item.magnitude === null
                  ? "Magnitude não informada"
                  : `Magnitude ${number(quake.item.magnitude)}`
              }
              aside={`${number(Math.round(quake.km))} km`}
              text={`${quake.item.place}, ${date(quake.item.occurred_at)}`}
              onSelect={onSelect}
            />
          ))}
        </Section>
      )}
      {empty && complete && (
        <div className="pt-4">
          <Notice title="Nada para mostrar aqui.">
            {allOn
              ? "Aumente o raio para procurar mais longe."
              : "Ligue outro tipo de dado ou aumente o raio."}
          </Notice>
        </div>
      )}
    </div>
  )
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="border-t">
      {rows.map(([name, value]) => (
        <div key={name} className="grid grid-cols-3 gap-3 border-b py-2.5">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="col-span-2 tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function WarningText({ warning }: { warning: Warning }) {
  return (
    <>
      {warning.risks.map((risk) => (
        <p key={risk}>{risk}</p>
      ))}
      <ul className="grid list-disc gap-2 pl-5">
        {warning.instructions.map((instruction) => (
          <li key={instruction}>{instruction.trim()}</li>
        ))}
      </ul>
    </>
  )
}

function heading(selected: Selected) {
  if (selected.kind === "weather") return selected.warning.event
  if (selected.kind === "quake") {
    const { magnitude } = selected.quake.item
    return magnitude === null
      ? "Tremor sem magnitude informada"
      : `Tremor de magnitude ${number(magnitude)}`
  }
  return `Foco de calor a ${number(Math.round(selected.fire.km))} km, ${side(selected.fire.degrees)}`
}

function rows(selected: Selected): [string, string][] {
  if (selected.kind === "weather") {
    const w = selected.warning
    return [
      ["Nível", warningLevel(w)],
      ["Quando", warningTime(w)],
      [
        "Granizo",
        w.hail ? "O aviso cita risco de granizo" : "O aviso não cita granizo",
      ],
      ["Fonte", "INMET"],
    ]
  }
  if (selected.kind === "quake") {
    const { item, km, degrees } = selected.quake
    return [
      ["Onde", item.place],
      ["Distância", `${number(Math.round(km))} km a ${side(degrees)}`],
      ["Quando", dateTime(item.occurred_at)],
      [
        "Profundidade",
        item.depth_km === null
          ? "Não informada"
          : `${number(item.depth_km)} km`,
      ],
      ["Coordenadas", `${item.latitude}, ${item.longitude}`],
      ["Fonte", "Centro de Sismologia da USP"],
    ]
  }
  const { item } = selected.fire
  return [
    ["Município", `${item.municipality.name}/${item.state}`],
    ["Visto às", when(item.detected_at)],
    ["Satélite", item.satellite],
    ["Bioma", item.biome ?? "Não informado"],
    [
      "Intensidade",
      item.frp === null ? "Não informada" : `${number(item.frp)} MW`,
    ],
    ["Coordenadas", `${item.latitude}, ${item.longitude}`],
    ["Fonte", "INPE, Programa Queimadas"],
  ]
}

export function Detail({
  selected,
  onBack,
  onApi,
}: {
  selected: Selected
  onBack: () => void
  onApi: () => void
}) {
  const point =
    selected.kind === "weather"
      ? undefined
      : selected.kind === "fire"
        ? selected.fire.item
        : selected.quake.item

  return (
    <div className="grid gap-4 pt-3">
      <Button
        variant="ghost"
        className="-ml-3 h-9 justify-self-start px-3"
        onClick={onBack}
        autoFocus
      >
        <ChevronLeftIcon data-icon="inline-start" />
        Voltar à lista
      </Button>
      <h2 className="text-answer">{heading(selected)}</h2>
      <Facts rows={rows(selected)} />
      {selected.kind === "weather" && (
        <WarningText warning={selected.warning} />
      )}
      {selected.kind === "fire" && (
        <Notice>
          Foco é calor visto por satélite e não confirma incêndio. Se você está
          vendo fogo, ligue <b>193</b>.
        </Notice>
      )}
      {point && (
        <div className="flex flex-wrap gap-2.5">
          <Button
            className="h-11 px-4"
            onClick={() => copy(`${point.latitude}, ${point.longitude}`)}
          >
            <CopyIcon data-icon="inline-start" />
            Copiar coordenadas
          </Button>
          <Button variant="outline" className="h-11 px-4" onClick={onApi}>
            Ver na API
          </Button>
        </div>
      )}
    </div>
  )
}
