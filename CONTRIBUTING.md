# Contributing

The server is in `api/`, the pages are in `web/`. Both need Node 24 or newer.

```sh
cd api
npm ci --ignore-scripts
npm run format:check && npm run lint && npm run typecheck && npm test && npm run build
```

The same line works in `web/`.

- `src/core/` holds the sources and the queries and knows nothing about HTTP. `src/http/` is a thin layer over it.
- Tests never touch the internet. To also check against the real servers: `VIGIA_LIVE=1 npm test`.
- A change in how a source is read comes with an example line in `test/fixtures/`.
- Never let a missing or old source look like "nothing happening".
- Nothing about who asked is logged or stored: no IP address, coordinate or city.

Code, commits and file names are in English.
