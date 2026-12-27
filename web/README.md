# Vigia and Vazou, web

Static front end: React, TypeScript, Vite, Tailwind and shadcn/ui.

```sh
npm ci --ignore-scripts
npm run dev     # http://localhost:5311, the API expected on port 5310
npm run build
npm test
```

## Pages

- `/`: Vigia, the map of fire, tremors and weather warnings.
- `/api` and `/fontes`: how to call the API, and where the data comes from.
- `/vazou`: Vazou, which tells whether an e-mail or a password showed up in a
  data breach. The browser asks XposedOrNot (e-mail) and Have I Been Pwned
  (password) directly. It also asks this project's API about LeakCheck, sending
  only a truncated hash of the e-mail (`POST /v1/leaks/email`). The API must
  have that search enabled and allow the page's origin.

Before committing: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`.

## Map data

- Borders: the IBGE municipal mesh carried by the API.
- City coordinates (`data/seats.json`): IBGE localities of 2010 and 2022, with
  the exceptions listed in `scripts/extract-seats.mjs` taken from Wikidata
  (CC0).
- Rivers, roads and streets: OpenFreeMap vector tiles, asked by the browser only
  when the person gets close. Without them the map keeps borders, hot spots and
  the ring. Credit, shown on the map:
  [OpenFreeMap](https://openfreemap.org),
  [© OpenMapTiles](https://openmaptiles.org) and
  [data from OpenStreetMap](https://www.openstreetmap.org/copyright).
