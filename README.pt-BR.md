# Vigia

[English](README.md)

Uma API aberta, um servidor MCP e um mapa que respondem a uma pergunta sobre o Brasil: **tem fogo, tremor ou aviso de tempo perto daqui?** Pergunte por cidade, ou por um ponto e um raio. Sem chave e sem cadastro.

**Use agora:** o mapa está em [vigia.apollyoncorp.com](https://vigia.apollyoncorp.com), com a API no mesmo endereço (`https://vigia.apollyoncorp.com/v1/nearby`). Você também pode rodar o seu.

## Como rodar

Com Docker, o projeto inteiro (telas, API e MCP) num endereço só:

```sh
docker compose up -d
```

Abra `http://localhost:8080`. O `compose.yaml` não publica porta, para uma plataforma rotear até `web:8080`; o `compose.override.yaml`, lido pelo comando acima, publica em `127.0.0.1`. O contêiner `web` repassa `/v1`, `/mcp` e `/openapi.json` para a API. Ele fala HTTP: ponha HTTPS na frente antes de abrir para outras pessoas, porque os navegadores só liberam o botão de localização e o Vazou em HTTPS ou `localhost`.

Defina no ambiente ou num arquivo `.env` ao lado do `compose.yaml`:

| Variável | Padrão | |
|---|---|---|
| `WEB_BIND`, `WEB_PORT` | `127.0.0.1`, `8080` | Onde o override publica o site |
| `RATE_LIMIT_PER_MINUTE` | `120` | Requisições por cliente |
| `CLIENT_IP_HEADER` | `x-real-ip` | Escrito pelo `web` com o endereço que ele vê. Atrás de outro proxy, informe o cabeçalho que esse proxy sobrescreve, como `cf-connecting-ip`, e não deixe mais nada chegar ao `web`: senão todos dividem um limite, ou um cliente forja o endereço |
| `MCP_ALLOWED_HOSTS` | nenhum | Nome público pelo qual o `/mcp` atende. Obrigatório atrás de um endereço público |
| `MCP_ALLOWED_ORIGINS` | nenhum | Outras páginas web que podem chamar o `/mcp` |
| `PUBLIC_MCP_URL` | nenhum | Endereço do MCP que a página da API mostra, como `https://example.org/mcp`. Entra no build das telas: rode `docker compose build` depois de mudar |
| `PUBLIC_API_URL` | nenhum | Endereço da API que a página mostra. Vazio é o endereço da própria página. Também entra no build |
| `LEAK_SEARCH` | `off` | `on` faz o Vazou consultar também o LeakCheck. Leia antes [Busca de vazamentos por e-mail](#busca-de-vazamentos-por-e-mail). Desligada, o Vazou avisa que a busca ficou incompleta |
| `LEAK_ALLOWED_ORIGINS` | nenhum | Obrigatória com a busca ligada, como `https://example.org` |
| `LEAK_LIMIT_PER_MINUTE` | `5` | Buscas por cliente |

Com Node 24 ou mais novo, só a API:

```sh
cd api
npm ci --ignore-scripts
npm run build
npm start
```

Ou só a imagem dela:

```sh
docker build -t vigia-api api
docker run --rm -p 3000:3000 vigia-api
```

A primeira coleta leva alguns segundos. Até lá a API responde 503.

```sh
curl 'http://localhost:3000/v1/nearby?lat=-20.5572&lon=-48.5678&radius_km=150'
```

A resposta traz `data.fires`, `data.earthquakes` e `data.warnings`, cada um com `status`, `count` e `items`. Um `count` igual a `null` quer dizer que a fonte está fora, o que não é zero. Exemplos completos: [nearby](docs/examples/nearby.json), [earthquakes](docs/examples/earthquakes.json), [warnings](docs/examples/warnings.json).

```sh
curl 'http://localhost:3000/v1/fires?lat=-20.5572&lon=-48.5678&radius_km=150&limit=1'
```

Uma resposta real:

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

| Endpoint | O que dá |
|---|---|
| `GET /v1/nearby` | Fogo, tremores e avisos em volta de um ponto ou num município |
| `GET /v1/fires` | Focos das últimas 48 horas |
| `GET /v1/fires/summary` | Contagem por estado, município, bioma e satélite |
| `GET /v1/earthquakes` | Tremores dos últimos 12 meses |
| `GET /v1/warnings` | Avisos de tempo em vigor ou anunciados |
| `GET /v1/status` | Idade e saúde do dado |
| `POST /mcp` | O servidor MCP |
| `GET /openapi.json` | O documento OpenAPI |

Parâmetros dos endpoints de fogo:

| Parâmetro | Valor |
|---|---|
| `uf` | Estado, como `SP` |
| `municipality` | Código IBGE de 7 dígitos |
| `lat`, `lon` | Seu ponto. Cada foco vem com distância e direção, do mais perto ao mais longe |
| `radius_km` | Até 500, padrão 50 |
| `since` | De `1h` a `48h`, ou um horário ISO 8601 |
| `satellite` | Como `GOES-19` |
| `limit`, `offset` | Até 1000 linhas, padrão 100. No resumo, paginam os municípios |

| Endpoint | Parâmetros |
|---|---|
| `/v1/earthquakes` | `lat`, `lon`, `radius_km`, `uf`, `days` (1 a 365), `min_magnitude`, `limit`, `offset` |
| `/v1/warnings` | `lat`, `lon`, `radius_km`, `uf`, `municipality`, `hail` (`true` ou `false`), `limit`, `offset` |
| `/v1/nearby` | `lat`, `lon`, `radius_km`, ou `municipality`; `limit` (linhas de cada tipo, padrão 20, até 100) |

| Variável | Padrão | |
|---|---|---|
| `PORT`, `HOST` | `3000`, `0.0.0.0` | |
| `RATE_LIMIT_PER_MINUTE` | `120` | Requisições por cliente |
| `MCP_ALLOWED_HOSTS` | nenhum | Nomes, além de `localhost`, pelos quais o `/mcp` atende, como `api.example.org`. Obrigatório atrás de um endereço público |
| `MCP_ALLOWED_ORIGINS` | nenhum | Nomes de host de outras páginas web que podem chamar o `/mcp` pelo navegador |
| `CLIENT_IP_HEADER` | nenhum | Cabeçalho com o endereço real do cliente, como `cf-connecting-ip`. Defina só atrás de um proxy que o sobrescreve. Atrás de um proxy sem ele, todos dividem o mesmo limite |

## MCP

`POST /mcp` fala Streamable HTTP, sem sessão, para um assistente fazer as mesmas perguntas. É só leitura e não tem chave. Aponte o seu cliente para ele:

```json
{
  "mcpServers": {
    "vigia": { "type": "http", "url": "http://localhost:3000/mcp" }
  }
}
```

No Claude Code: `claude mcp add --transport http vigia http://localhost:3000/mcp`. O servidor público é `https://vigia.apollyoncorp.com/mcp`. Depois pergunte, por exemplo: "tem fogo ou aviso de granizo perto de Barretos?".

| Ferramenta | O que faz |
|---|---|
| `check_location` | Fogo, tremores e avisos em volta de um ponto ou num município |
| `search_fires`, `summarize_fires` | Focos, listados ou contados |
| `search_earthquakes` | Tremores |
| `get_weather_warnings` | Avisos, sem os polígonos das áreas |
| `get_data_status` | Idade e saúde do dado |

Uma ferramenta devolve no máximo 50 linhas e diz o total. Só atende pedidos cujo `Host` seja `localhost` ou esteja em `MCP_ALLOWED_HOSTS`, aceita uma mensagem por requisição e divide o limite de requisições com a API.

## As telas

Com a API rodando na porta 3000, em outro terminal:

```sh
cd web
npm ci --ignore-scripts
API_PROXY_TARGET=http://127.0.0.1:3000 npm run dev
```

Abra `http://localhost:5311` para ver o mapa. `npm run build` grava os arquivos estáticos em `web/dist`; `VITE_API_URL` define o endereço de uma API servida em outro lugar.

### Vazou

`http://localhost:5311/vazou` é uma segunda página do mesmo projeto, sobre vazamento de dados, e não tem a ver com o mapa.

- **E-mail:** o endereço vai do seu navegador direto ao [XposedOrNot](https://xposedornot.com/), e a página lista os vazamentos em que ele apareceu. Vazamentos marcados como sensíveis nunca aparecem.
- **Senha:** o navegador gera um código SHA-1 e envia só os 5 primeiros caracteres ao [Have I Been Pwned](https://haveibeenpwned.com/Passwords). A senha não sai do seu aparelho, e nenhuma senha vazada é mostrada.

## Busca de vazamentos por e-mail

Desligada por padrão. Com `LEAK_SEARCH=on`, o servidor também atende `POST /v1/leaks/email`, uma segunda fonte para a página Vazou: a API pública do [LeakCheck](https://leakcheck.io/), que não aceita chamadas do navegador.

```sh
LEAK_SEARCH=on LEAK_ALLOWED_ORIGINS=http://localhost:5311 npm start

curl -X POST http://localhost:3000/v1/leaks/email \
  -H 'Origin: http://localhost:5311' -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com"}'
```

| Variável | Padrão | |
|---|---|---|
| `LEAK_SEARCH` | `off` | `on` cria a rota |
| `LEAK_ALLOWED_ORIGINS` | nenhum | Origens das páginas que podem buscar, separadas por vírgula. Obrigatória quando ligada |
| `LEAK_LIMIT_PER_MINUTE` | `5` | Buscas por cliente |

- O corpo é `{"email_hash": "..."}`, o SHA-256 do endereço em minúsculas (24 ou 64 caracteres hexadecimais), ou `{"email": "..."}`. Mandando o hash, o endereço nunca chega ao servidor. Nos dois casos o LeakCheck recebe só 24 caracteres do hash. O hash de um e-mail pode ser adivinhado, então trate como dado pessoal também.
- Nada de uma busca é registrado em log, guardado em cache ou armazenado. A rota não está no documento OpenAPI nem no servidor MCP.
- A resposta traz `found`, `leaks` (nome, mês, `password_listed` e os ids nas listas do XposedOrNot e do Have I Been Pwned), `unnamed` (quantos, e os meses), `data_types`, `notice` e `sources`.
- Um vazamento só tem o nome mostrado quando está na lista pública do XposedOrNot ou do Have I Been Pwned e não é marcado como sensível lá. Os outros são só contados. Os sensíveis não aparecem nem entram na contagem, e `notice` diz isso em toda resposta. `data_types` é do conjunto dos vazamentos, nunca de um site.
- `503` (`busy`, `source_limited` ou `source_unavailable`) quer dizer que a busca não foi feita. Nunca quer dizer que nada foi achado. `429` é o limite do cliente, `403` uma origem não permitida.
- O LeakCheck permite uma requisição por segundo, então o servidor enfileira poucas e recusa o resto. Rode uma réplica.
- A conferência de `Origin` barra outras páginas web. Um programa consegue forjar o cabeçalho, e aí só os limites o seguram.
- Uma página que mostra esses resultados precisa mostrar o link "Powered by LeakCheck" e um link para o [Have I Been Pwned](https://haveibeenpwned.com/), cuja lista de vazamentos é CC BY 4.0.

## O que ele responde

| | Fonte | O que você recebe |
|---|---|---|
| Fogo | [INPE, Programa Queimadas](https://terrabrasilis.dpi.inpe.br/queimadas/portal/) | Focos de calor vistos por satélite, com distância, direção, município e hora |
| Tremores | [Centro de Sismologia da USP](https://www.moho.iag.usp.br/) | Tremores registrados no Brasil nos últimos 12 meses, inclusive os pequenos |
| Avisos de tempo | [INMET](https://avisos.inmet.gov.br/) | Avisos oficiais em vigor ou anunciados, e se citam granizo |

## Como ele trata o dado

- O Vigia consulta as fontes de tempos em tempos (arquivos de 10 minutos do INPE a cada 5 min, diários do INPE a cada 15, USP e INMET a cada 10) e responde da memória. Seu pedido nunca espera por uma fonte.
- Toda resposta diz a idade do dado, em `meta.sources[].status`:
  - `ok`: tudo foi coletado e o dado é recente.
  - `partial`: uma coleta ainda não terminou, falhou na última tentativa, ou um arquivo ou item não pôde ser lido. Pode faltar algo na lista.
  - `stale`: dado do INPE com mais de 90 minutos, da USP com mais de 60, do INMET com mais de 30. Também pode estar incompleto.
  - `unavailable`: não há o que responder. INPE com mais de 48 horas, USP com mais de 24, INMET com mais de 3.

  Quando falta algo, a fonte traz também um `warning`, mesmo se o status for `stale`.
- Sem dado para responder, vem um 503, e lista vazia nunca quer dizer "não há nada". Uma fonte fora não derruba as outras: `/v1/nearby` responde com o que tem, com `count: null` na que falta, e só responde 503 com as três fora.
- Só o Brasil. Um fogo do outro lado da fronteira não é listado.
- Foco é calor visto por satélite. Não confirma incêndio, e um mesmo fogo pode aparecer mais de uma vez.
- O arquivo de 10 minutos não diz o município, então o Vigia o encontra nos limites do [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas). Comparado ao município que o INPE dá para setembro de 2026 (777.214 pontos), acertou 99,53%. As diferenças ficam nas divisas.
- `biome` e `frp` vêm do arquivo diário e são `null` até ele trazer o foco.
- Um tremor conta como do Brasil quando o epicentro está dentro dos limites do IBGE ou a USP dá a ele um estado brasileiro, como faz no mar ("Plataforma Continental/SP"). Na lista de dezembro de 2026, 44 estavam dentro e 6 no mar, de 10 a 215 km dos limites. Tremores logo além da fronteira não entram.
- `depth_km` é `null` quando a USP dá 0, que ela escreve para profundidade fixada por um operador, não medida.
- Um aviso sai da lista na hora em que termina, mesmo se o INMET parar de responder. O INMET publica em horário de Brasília; o Vigia responde em UTC. `hail` é verdadeiro quando o texto de risco cita granizo. Aviso é previsão, não registro de que aconteceu.
- Os textos da USP e do INMET vêm como eles escrevem, sem marcação.
- O Vigia não registra nem guarda quem perguntou. O limite de requisições conta os endereços em memória por um minuto.

**O Vigia não é serviço de emergência.** Ligue 193 (bombeiros) ou 199 (defesa civil).

## Plano

1. Fogo: o coletor do INPE, a busca por cidade e raio e a API HTTP. **Feito.**
2. Tremores, avisos de tempo, a consulta única "perto daqui" e o servidor MCP. **Feito.**
3. O mapa. **Feito.** A primeira versão pública é o próximo passo.

A API é escrita em TypeScript com NestJS, as telas com React, Vite, Tailwind e shadcn/ui. O visual está em [docs/design.md](docs/design.md), em inglês.

## Licença

O código é [MIT](LICENSE). Os dados são do INPE, do Centro de Sismologia da USP e do INMET, e os limites são do IBGE: dê o crédito a eles quando usar. Cada resposta traz o crédito em `meta.sources`.

Os rios, as estradas e as ruas do mapa vêm do [OpenFreeMap](https://openfreemap.org), [© OpenMapTiles](https://openmaptiles.org), com [dados do OpenStreetMap](https://www.openstreetmap.org/copyright).

Feito pela [Apollyon](https://apollyoncorp.com).
