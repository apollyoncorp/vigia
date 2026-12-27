# Vigia

[Português](README.pt-BR.md)

An open API, an MCP server and a map that answer one question about Brazil: **is there fire, an earthquake or a weather warning near here?** Ask by city, or by a point and a radius. No key, no sign-up.

**Use it now:** the map is at [vigia.apollyoncorp.com](https://vigia.apollyoncorp.com), with the API on the same address (`https://vigia.apollyoncorp.com/v1/nearby`). You can also run your own.

## Run it

With Docker, the whole project (pages, API and MCP) on one address:

```sh
docker compose up -d
```

Open `http://localhost:8080`. `compose.yaml` publishes no port, so a platform can route to `web:8080`; `compose.override.yaml`, read by the command above, publishes it on `127.0.0.1`. The `web` container passes `/v1`, `/mcp` and `/openapi.json` to the API. It speaks HTTP: put HTTPS in front of it before opening it to others, since browsers only offer the location button and Vazou on HTTPS or `localhost`.

Set these in the environment or in a `.env` file next to `compose.yaml`:

| Variable | Default | |
|---|---|---|
| `WEB_BIND`, `WEB_PORT` | `127.0.0.1`, `8080` | Where the override publishes the site |
| `RATE_LIMIT_PER_MINUTE` | `120` | Requests per client |
| `CLIENT_IP_HEADER` | `x-real-ip` | Written by `web` with the address it sees. Behind another proxy, name the header that proxy overwrites, such as `cf-connecting-ip`, and let nothing else reach `web`: otherwise everyone shares one limit, or a client can forge it |
| `MCP_ALLOWED_HOSTS` | none | Public name under which `/mcp` is served. Required behind a public address |
| `MCP_ALLOWED_ORIGINS` | none | Other web pages that may call `/mcp` |
| `PUBLIC_MCP_URL` | none | Address the API page shows for MCP, such as `https://example.org/mcp`. Built into the pages: run `docker compose build` after changing it |
| `PUBLIC_API_URL` | none | Address the API page shows. Empty is the address of the page. Also built in |
| `LEAK_SEARCH` | `off` | `on` lets Vazou ask LeakCheck too. Read [Searching leaks by e-mail](#searching-leaks-by-e-mail) first. While it is off, Vazou says that search was incomplete |
| `LEAK_ALLOWED_ORIGINS` | none | Required with the search on, such as `https://example.org` |
| `LEAK_LIMIT_PER_MINUTE` | `5` | Searches per client |

With Node 24 or newer, the API alone:

```sh
cd api
npm ci --ignore-scripts
npm run build
npm start
```

Or its image alone:

```sh
docker build -t vigia-api api
docker run --rm -p 3000:3000 vigia-api
```

The first collection takes a few seconds. Until then the API answers 503.

```sh
curl 'http://localhost:3000/v1/nearby?lat=-20.5572&lon=-48.5678&radius_km=150'
```

It answers with `data.fires`, `data.earthquakes` and `data.warnings`, each with `status`, `count` and `items`. A `count` of `null` means the source is down, which is not zero. Full examples: [nearby](docs/examples/nearby.json), [earthquakes](docs/examples/earthquakes.json), [warnings](docs/examples/warnings.json).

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
| `GET /v1/nearby` | Fire, tremors and warnings around a point or in a municipality |
| `GET /v1/fires` | Hot spots of the last 48 hours |
| `GET /v1/fires/summary` | Counts by state, municipality, biome and satellite |
| `GET /v1/earthquakes` | Tremors of the last 12 months |
| `GET /v1/warnings` | Weather warnings in force or announced |
| `GET /v1/status` | Age and health of the data |
| `POST /mcp` | The MCP server |
| `GET /openapi.json` | The OpenAPI document |

Parameters of the fire endpoints:

| Parameter | Value |
|---|---|
| `uf` | State, such as `SP` |
| `municipality` | 7 digit IBGE code |
| `lat`, `lon` | Your point. Each hot spot then has distance and direction, nearest first |
| `radius_km` | Up to 500, default 50 |
| `since` | `1h` to `48h`, or an ISO 8601 time |
| `satellite` | Such as `GOES-19` |
| `limit`, `offset` | Up to 1000 rows, default 100. In the summary they page the municipalities |

| Endpoint | Parameters |
|---|---|
| `/v1/earthquakes` | `lat`, `lon`, `radius_km`, `uf`, `days` (1 to 365), `min_magnitude`, `limit`, `offset` |
| `/v1/warnings` | `lat`, `lon`, `radius_km`, `uf`, `municipality`, `hail` (`true` or `false`), `limit`, `offset` |
| `/v1/nearby` | `lat`, `lon`, `radius_km`, or `municipality`; `limit` (rows of each kind, default 20, up to 100) |

| Variable | Default | |
|---|---|---|
| `PORT`, `HOST` | `3000`, `0.0.0.0` | |
| `RATE_LIMIT_PER_MINUTE` | `120` | Requests per client |
| `MCP_ALLOWED_HOSTS` | none | Names, besides `localhost`, under which `/mcp` is served, such as `api.example.org`. Required behind a public address |
| `MCP_ALLOWED_ORIGINS` | none | Host names of other web pages that may call `/mcp` from a browser |
| `CLIENT_IP_HEADER` | none | Header with the real client address, such as `cf-connecting-ip`. Set it only behind a proxy that overwrites it. Behind a proxy without it, everyone shares one limit |

## MCP

`POST /mcp` speaks Streamable HTTP, without sessions, so an assistant can ask the same questions. It is read only and has no key. Point your client to it:

```json
{
  "mcpServers": {
    "vigia": { "type": "http", "url": "http://localhost:3000/mcp" }
  }
}
```

With Claude Code: `claude mcp add --transport http vigia http://localhost:3000/mcp`. The public server is `https://vigia.apollyoncorp.com/mcp`.

| Tool | What it does |
|---|---|
| `check_location` | Fire, tremors and warnings around a point or in a municipality |
| `search_fires`, `summarize_fires` | Hot spots, listed or counted |
| `search_earthquakes` | Tremors |
| `get_weather_warnings` | Warnings, without the area polygons |
| `get_data_status` | Age and health of the data |

A tool returns at most 50 rows and says the total. It answers only requests whose `Host` is `localhost` or listed in `MCP_ALLOWED_HOSTS`, takes one message per request, and shares the rate limit of the API.

## The web pages

With the API running on port 3000, in another terminal:

```sh
cd web
npm ci --ignore-scripts
API_PROXY_TARGET=http://127.0.0.1:3000 npm run dev
```

Open `http://localhost:5311` for the map. `npm run build` writes the static files to `web/dist`; `VITE_API_URL` sets the address of an API served elsewhere.

### Vazou

`http://localhost:5311/vazou` is a second page from the same project, about data leaks, not about the map. It is in Portuguese.

- **E-mail:** the address goes from your browser straight to [XposedOrNot](https://xposedornot.com/), and the page lists the breaches it appeared in. Breaches marked as sensitive are never shown.
- **Password:** the browser makes a SHA-1 hash and sends only its first 5 characters to [Have I Been Pwned](https://haveibeenpwned.com/Passwords). The password never leaves your machine, and no leaked password is ever shown.

## Searching leaks by e-mail

Off by default. With `LEAK_SEARCH=on`, the server also answers `POST /v1/leaks/email`, a second source for the Vazou page: the public API of [LeakCheck](https://leakcheck.io/), which does not accept calls from a browser.

```sh
LEAK_SEARCH=on LEAK_ALLOWED_ORIGINS=http://localhost:5311 npm start

curl -X POST http://localhost:3000/v1/leaks/email \
  -H 'Origin: http://localhost:5311' -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com"}'
```

| Variable | Default | |
|---|---|---|
| `LEAK_SEARCH` | `off` | `on` adds the route |
| `LEAK_ALLOWED_ORIGINS` | none | Origins of the pages that may search, separated by commas. Required when on |
| `LEAK_LIMIT_PER_MINUTE` | `5` | Searches per client |

- The body is `{"email_hash": "..."}`, the SHA-256 of the address in lower case (24 or 64 hex characters), or `{"email": "..."}`. Send the hash and the address never reaches the server. Either way LeakCheck receives only 24 characters of the hash. A hash of an e-mail address can be guessed, so treat it as personal data too.
- Nothing about a search is logged, cached or stored. The route is not in the OpenAPI document or in the MCP server.
- The answer has `found`, `leaks` (name, month, `password_listed`, and the ids in the XposedOrNot and Have I Been Pwned lists), `unnamed` (how many, and their months), `data_types`, `notice` and `sources`.
- A breach is named only when it is in the public list of XposedOrNot or of Have I Been Pwned and not marked as sensitive there. The others are only counted. Sensitive ones are neither named nor counted, and `notice` says so in every answer. `data_types` belongs to all breaches together, never to one site.
- `503` (`busy`, `source_limited` or `source_unavailable`) means the search was not done. It never means that nothing was found. `429` is the limit of the client, `403` an origin that is not allowed.
- LeakCheck allows one request a second, so the server queues a few and refuses the rest. Run one replica.
- The `Origin` check keeps other web pages out. A program can forge it, and then only the limits hold it back.
- A page that shows these results must show a "Powered by LeakCheck" link, and a link to [Have I Been Pwned](https://haveibeenpwned.com/), whose breach list is under CC BY 4.0.

## What it answers

| | Source | What you get |
|---|---|---|
| Fire | [INPE, Programa Queimadas](https://terrabrasilis.dpi.inpe.br/queimadas/portal/) | Hot spots seen by satellite, with distance, direction, municipality and time |
| Earthquakes | [Centro de Sismologia, USP](https://www.moho.iag.usp.br/) | Tremors recorded in Brazil in the last 12 months, small ones included |
| Weather warnings | [INMET](https://avisos.inmet.gov.br/) | Official warnings in force or announced, and whether they mention hail |

## How it treats the data

- Vigia collects on a schedule (INPE 10 minute files every 5 minutes, INPE daily files every 15, USP and INMET every 10) and answers from memory. Your request never waits for a source.
- Every answer says how old the data is, in `meta.sources[].status`:
  - `ok`: everything was collected and the data is recent.
  - `partial`: a collection has not finished, failed the last time, or a file or entry could not be read. Something may not be listed.
  - `stale`: INPE data more than 90 minutes old, USP more than 60, INMET more than 30. It may also be incomplete.
  - `unavailable`: there is nothing to answer from. INPE older than 48 hours, USP than 24, INMET than 3.

  When something is missing, the source also carries a `warning`, even if the status is `stale`.
- With no data to answer from, you get a 503, and an empty list never stands in for "nothing". One source down does not take the others: `/v1/nearby` answers with what it has, with `count: null` for the missing one, and answers 503 only when all three are down.
- Brazil only. A fire across the border is not listed.
- A hot spot is heat seen by a satellite. It does not confirm a fire, and one fire can show up more than once.
- The 10 minute file does not say the municipality, so Vigia finds it in the [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas) boundaries. Against the municipality INPE gives for September 2026 (777,214 points), it matched 99.53%. Differences are at the borders.
- `biome` and `frp` come from the daily file and are `null` until it includes the detection.
- A tremor counts as Brazilian when its epicentre is inside the IBGE boundaries or USP names a Brazilian state for it, as it does off the coast ("Plataforma Continental/SP"). On the list of December 2026, 44 were inside and 6 at sea, 10 to 215 km from the boundaries. Tremors just across a border are not listed.
- `depth_km` is `null` when USP gives 0, which it writes for a depth set by an operator, not measured.
- A warning leaves the list at its end time, even if INMET stops answering. INMET publishes in Brasília time; Vigia answers in UTC. `hail` is true when the risk text mentions hail ("granizo"). A warning is a forecast, not a report that it happened.
- Texts of USP and INMET are returned as they write them, in Portuguese, without markup.
- Vigia does not log or store who asked. The rate limit counts addresses in memory for one minute.

**Vigia is not an emergency service.** In Brazil, call 193 (fire department) or 199 (civil defense).

## Plan

1. Fire: the INPE collector, search by city and radius, and the HTTP API. **Done.**
2. Earthquakes, weather warnings, one "near here" query, and the MCP server. **Done.**
3. The map. **Done.** The first public version is next.

The API is written in TypeScript with NestJS, the pages with React, Vite, Tailwind and shadcn/ui. The look is described in [docs/design.md](docs/design.md).

## License

The code is [MIT](LICENSE). The data comes from INPE, the USP Seismology Center and INMET, and the boundaries from IBGE: credit them when you use it. Each answer carries the credit in `meta.sources`.

The rivers, roads and streets on the map come from [OpenFreeMap](https://openfreemap.org), [© OpenMapTiles](https://openmaptiles.org), with [data from OpenStreetMap](https://www.openstreetmap.org/copyright).

Made by [Apollyon](https://apollyoncorp.com).
