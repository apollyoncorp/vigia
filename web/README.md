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
  data breach. It asks XposedOrNot and Have I Been Pwned straight from the
  browser.

Before committing: `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`.

## Map data

- Borders: the IBGE municipal mesh carried by the API.
- City coordinates (`data/seats.json`): IBGE localities of 2010 and 2022, with
  the exceptions listed in `scripts/extract-seats.mjs` taken from Wikidata
  (CC0).
