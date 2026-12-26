# Vigia

[Português](README.pt-BR.md)

An open API, MCP server and map that answer one question about Brazil: **is there fire, an earthquake or a weather warning near here?** Ask by city, or by a point and a radius. No key, no sign-up.

**State:** just started. Nothing runs yet, and there is no public address. This README describes what is being built, in the open, from the first commit.

## What it will answer

| | Source | What you get |
|---|---|---|
| Fire | [INPE, Programa Queimadas](https://terrabrasilis.dpi.inpe.br/queimadas/portal/) | Hot spots seen by satellite, with distance, direction, municipality and time |
| Earthquakes | [Centro de Sismologia, USP](https://www.moho.iag.usp.br/) | Tremors recorded in Brazil in the last 12 months, small ones included |
| Weather warnings | [INMET](https://avisos.inmet.gov.br/) | Official warnings in force or announced, and whether they mention hail |

## How it treats the data

- Vigia collects from the sources on a schedule and answers from memory. Your request never waits for them.
- Every answer says how old the data is.
- When a source is down, the answer says so. An empty list never stands in for "no fire".
- A hot spot is heat seen by a satellite. It does not confirm a fire, and one fire can show up more than once.
- A warning is a forecast of risk, not a record of what happened.

**Vigia is not an emergency service.** In Brazil, call 193 (fire department) or 199 (civil defense).

## Plan

1. Fire: the INPE collector, search by city and radius, and the HTTP API.
2. Earthquakes, weather warnings, one "near here" query, and the MCP server.
3. The map and the first public version.

The API is written in TypeScript with NestJS, the map with React and Vite. The look is described in [docs/design.md](docs/design.md).

## License

The code is [MIT](LICENSE). The data belongs to INPE, USP and INMET: credit them when you use it.

Made by [Apollyon](https://apollyoncorp.com).
