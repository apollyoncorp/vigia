// Writes data/seats.json, the coordinate of every municipal seat.
//
// Sources, both IBGE, with the exceptions below from Wikidata:
// 2010: Cadastro de localidades selecionadas, rows of level 1 ("cidade")
//   .../estrutura_territorial/localidades/cadastro_de_localidades_selecionadas_2010/Shapefile_SHP/BR_Localidades_2010_v1.dbf
// 2022: Localidades do Brasil, only for the municipalities created after 2010
//   .../estrutura_territorial/localidades/Localidades_do_Brasil/2022/Localidades_Brasil_gpkg.zip
//   under https://geoftp.ibge.gov.br/organizacao_do_territorio
//
// 2022 is not the base because its "cidade" point is far from the town in
// several places (Manicoré by 237 km, Porto Velho by 98 km).
//
// node scripts/extract-seats.mjs <2010.dbf> <2022.gpkg>
import { readFileSync, writeFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"

const [dbf, gpkg] = process.argv.slice(2)
if (!dbf || !gpkg) throw new Error("usage: extract-seats.mjs <dbf> <gpkg>")

// Exceptions: the IBGE point of the 2010 file is 4 km or more from the city.
// Source: Wikidata (CC0), coordinate location (P625), read on 2026-12-26.
const FROM_WIKIDATA = {
  1100205: [-63.904, -8.762], // Porto Velho/RO
  3550308: [-46.634, -23.55], // São Paulo/SP
  4208450: [-48.616, -26.117], // Itapoá/SC
  4119954: [-48.358, -25.577], // Pontal do Paraná/PR
  2503803: [-35.326, -7.103], // Caldas Brandão/PB
  2408102: [-35.209, -5.795], // Natal/RN
  2304400: [-38.528, -3.728], // Fortaleza/CE
  4314423: [-51.136, -29.444], // Picada Café/RS
  4215109: [-49.366, -26.923], // Rodeio/SC
  2927705: [-39.025, -16.278], // Santa Cruz Cabrália/BA
  4301057: [-49.889, -29.551], // Arroio do Sal/RS
  3170107: [-47.932, -19.748], // Uberaba/MG
  4213500: [-48.553, -27.158], // Porto Belo/SC
  4314407: [-52.343, -31.772], // Pelotas/RS
  2614857: [-35.105, -8.76], // Tamandaré/PE
  1400159: [-59.833, 3.36], // Bonfim/RR
}

const round = (lon, lat) => [Number(lon.toFixed(3)), Number(lat.toFixed(3))]

/** Rows of a dBase III file as objects of trimmed text. */
function* table(file) {
  const bytes = readFileSync(file)
  const count = bytes.readUInt32LE(4)
  const header = bytes.readUInt16LE(8)
  const size = bytes.readUInt16LE(10)
  const fields = []
  for (let at = 32; bytes[at] !== 13; at += 32)
    fields.push([
      bytes.toString("latin1", at, at + 11).split("\0")[0],
      bytes[at + 16],
    ])
  for (let i = 0; i < count; i++) {
    let at = header + i * size + 1
    const row = {}
    for (const [name, width] of fields) {
      row[name] = bytes.toString("latin1", at, at + width).trim()
      at += width
    }
    yield row
  }
}

const seats = {}
for (const row of table(dbf))
  if (row.CD_NIVEL === "1")
    seats[row.CD_GEOCODM] = round(Number(row.LONG), Number(row.LAT))

// Fernando de Noronha is not a municipality: in 2022 it only has the row of its
// state district. It is used only if the 2010 file lacks it.
const rows = new DatabaseSync(gpkg, { readOnly: true })
  .prepare(
    `select distinct CD_MUN code, LONG_LOCALIDADE lon, LAT_LOCALIDADE lat
     from BR_localidades_2022
     where CT_LOCALIDADE = 'Cidade'
        or CT_LOCALIDADE = 'Distrito Estadual de Fernando de Noronha'`
  )
  .all()
const added = []
for (const { code, lon, lat } of rows)
  if (!seats[code]) {
    seats[code] = round(lon, lat)
    added.push(code)
  }

Object.assign(seats, FROM_WIKIDATA)
writeFileSync(
  new URL("../data/seats.json", import.meta.url),
  JSON.stringify(seats) + "\n"
)
console.log(`seats: ${Object.keys(seats).length}, from 2022: ${added}`)
