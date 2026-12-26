# Vigia

[Português](README.pt-BR.md)

An open API, and later an MCP server and a map, that answer one question about Brazil: **is there fire, an earthquake or a weather warning near here?** Ask by city, or by a point and a radius. No key, no sign-up.

**State:** the fire API works and you can run it yourself. There is no public address yet. Earthquakes, weather warnings, the MCP server and the map are not built.

## Run it

With Node 24 or newer:

```sh
cd api
npm ci --ignore-scripts
npm run build
npm start
```

Or with Docker:

```sh
docker build -t vigia-api api
docker run --rm -p 3000:3000 vigia-api
```

The first collection takes a few seconds. Until then the API answers 503.

```sh
curl 'http://localhost:3000/v1/fires?lat=-20.5572&lon=-48.5678&radius_km=150&limit=1'
```

A real answer:

```json
{
  "data": [
    {
      "latitude": -20.5654,
      "longitude": -48.70031,
      "detected_at": "2026-12-25T16:15:00Z",
      "satellite": "NOAA-21",
      "state": "SP",
      "municipality": { "ibge_code": 3505500, "name": "Barretos" },
      "biome": "Cerrado",
      "frp": 2.8,
      "distance_km": 13.8,
      "bearing_deg": 266,
      "side": "west"
    }
  ],
  "pagination": { "total": 45, "limit": 1, "offset": 0 },
  "meta": {
    "generated_at": "2026-12-26T20:05:05Z",
    "window_hours": 48,
    "sources": [
      {
        "id": "inpe",
        "name": "INPE, Programa Queimadas",
        "url": "https://terrabrasilis.dpi.inpe.br/queimadas/portal/",
        "credit": "Source: INPE (Instituto Nacional de Pesquisas Espaciais), Programa Queimadas.",
        "fetched_at": "2026-12-26T20:04:58Z",
        "data_as_of": "2026-12-26T19:40:00Z",
        "age_seconds": 1505,
        "status": "ok"
      }
    ],
    "notice": "A hot spot is heat seen by a satellite in Brazil. It does not confirm a fire, and one fire can show up more than once. This is not an emergency service: call 193 or 199."
  }
}
```

| Endpoint | What it gives |
|---|---|
| `GET /v1/fires` | Hot spots of the last 48 hours |
| `GET /v1/fires/summary` | Counts by state, municipality, biome and satellite |
| `GET /v1/status` | Age and health of the data |
| `GET /openapi.json` | The OpenAPI document |

| Parameter | Value |
|---|---|
| `uf` | State, such as `SP` |
| `municipality` | 7 digit IBGE code |
| `lat`, `lon` | Your point. Each hot spot then has distance and direction, nearest first |
| `radius_km` | Up to 500, default 50 |
| `since` | `1h` to `48h`, or an ISO 8601 time |
| `satellite` | Such as `GOES-19` |
| `limit`, `offset` | Up to 1000 rows, default 100. In the summary they page the municipalities |

| Variable | Default | |
|---|---|---|
| `PORT`, `HOST` | `3000`, `0.0.0.0` | |
| `RATE_LIMIT_PER_MINUTE` | `120` | Requests per client |
| `CLIENT_IP_HEADER` | none | Header with the real client address, such as `cf-connecting-ip`. Set it only behind a proxy that overwrites it. Behind a proxy without it, everyone shares one limit |

## What it will answer

| | Source | What you get |
|---|---|---|
| Fire | [INPE, Programa Queimadas](https://terrabrasilis.dpi.inpe.br/queimadas/portal/) | Hot spots seen by satellite, with distance, direction, municipality and time |
| Earthquakes | [Centro de Sismologia, USP](https://www.moho.iag.usp.br/) | Tremors recorded in Brazil in the last 12 months, small ones included |
| Weather warnings | [INMET](https://avisos.inmet.gov.br/) | Official warnings in force or announced, and whether they mention hail |

## How it treats the data

- Vigia collects from INPE on a schedule (the 10 minute files every 5 minutes, the daily files every 15) and answers from memory. Your request never waits for INPE.
- Every answer says how old the data is, in `meta.sources[].status`:
  - `ok`: everything was collected and the data is recent.
  - `partial`: a feed has not finished its first collection, failed the last time, or a file is missing. There may be hot spots that are not listed.
  - `stale`: the data is more than 90 minutes old. It may also be incomplete.
  - `unavailable`: there is nothing to answer from, and you get a 503.

  When something is missing, the source also carries a `warning`, even if the status is `stale`.
- With no data to answer from, you get a 503. An empty list never stands in for "no fire".
- Brazil only. A fire across the border is not listed.
- A hot spot is heat seen by a satellite. It does not confirm a fire, and one fire can show up more than once.
- The 10 minute file does not say the municipality, so Vigia finds it in the [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas) boundaries. Against the municipality INPE gives for September 2026 (777,214 points), it matched 99.53%. Differences are at the borders.
- `biome` and `frp` come from the daily file and are `null` until it includes the detection.
- Vigia does not log or store who asked. The rate limit counts addresses in memory for one minute.

**Vigia is not an emergency service.** In Brazil, call 193 (fire department) or 199 (civil defense).

## Plan

1. Fire: the INPE collector, search by city and radius, and the HTTP API. **Done.**
2. Earthquakes, weather warnings, one "near here" query, and the MCP server.
3. The map and the first public version.

The API is written in TypeScript with NestJS, the map with React and Vite. The look is described in [docs/design.md](docs/design.md).

## License

The code is [MIT](LICENSE). The fire data comes from INPE and the boundaries from IBGE: credit them when you use it.

Made by [Apollyon](https://apollyoncorp.com).
