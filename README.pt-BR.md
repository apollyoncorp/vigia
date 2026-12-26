# Vigia

[English](README.md)

Uma API aberta, e depois um servidor MCP e um mapa, que respondem a uma pergunta sobre o Brasil: **tem fogo, tremor ou aviso de tempo perto daqui?** Pergunte por cidade, ou por um ponto e um raio. Sem chave e sem cadastro.

**Estado:** a API de fogo funciona e você pode rodar a sua. Ainda não há endereço público. Tremores, avisos de tempo, o servidor MCP e o mapa não foram feitos.

## Como rodar

Com Node 24 ou mais novo:

```sh
cd api
npm ci --ignore-scripts
npm run build
npm start
```

Ou com Docker:

```sh
docker build -t vigia-api api
docker run --rm -p 3000:3000 vigia-api
```

A primeira coleta leva alguns segundos. Até lá a API responde 503.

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
| `GET /v1/fires` | Focos das últimas 48 horas |
| `GET /v1/fires/summary` | Contagem por estado, município, bioma e satélite |
| `GET /v1/status` | Idade e saúde do dado |
| `GET /openapi.json` | O documento OpenAPI |

| Parâmetro | Valor |
|---|---|
| `uf` | Estado, como `SP` |
| `municipality` | Código IBGE de 7 dígitos |
| `lat`, `lon` | Seu ponto. Cada foco vem com distância e direção, do mais perto ao mais longe |
| `radius_km` | Até 500, padrão 50 |
| `since` | De `1h` a `48h`, ou um horário ISO 8601 |
| `satellite` | Como `GOES-19` |
| `limit`, `offset` | Até 1000 linhas, padrão 100. No resumo, paginam os municípios |

| Variável | Padrão | |
|---|---|---|
| `PORT`, `HOST` | `3000`, `0.0.0.0` | |
| `RATE_LIMIT_PER_MINUTE` | `120` | Requisições por cliente |
| `CLIENT_IP_HEADER` | nenhum | Cabeçalho com o endereço real do cliente, como `cf-connecting-ip`. Defina só atrás de um proxy que o sobrescreve. Atrás de um proxy sem ele, todos dividem o mesmo limite |

## O que ele vai responder

| | Fonte | O que você recebe |
|---|---|---|
| Fogo | [INPE, Programa Queimadas](https://terrabrasilis.dpi.inpe.br/queimadas/portal/) | Focos de calor vistos por satélite, com distância, direção, município e hora |
| Tremores | [Centro de Sismologia da USP](https://www.moho.iag.usp.br/) | Tremores registrados no Brasil nos últimos 12 meses, inclusive os pequenos |
| Avisos de tempo | [INMET](https://avisos.inmet.gov.br/) | Avisos oficiais em vigor ou anunciados, e se citam granizo |

## Como ele trata o dado

- O Vigia consulta o INPE de tempos em tempos (os arquivos de 10 minutos a cada 5 min, os diários a cada 15) e responde da memória. Seu pedido nunca espera pelo INPE.
- Toda resposta diz a idade do dado, em `meta.sources[].status`:
  - `ok`: tudo foi coletado e o dado é recente.
  - `partial`: um dos tipos de arquivo ainda não completou a primeira coleta, falhou na última tentativa ou tem arquivo faltando. Pode haver focos que não aparecem.
  - `stale`: o dado tem mais de 90 minutos. Também pode estar incompleto.
  - `unavailable`: não há o que responder, e vem um 503.

  Quando falta algo, a fonte traz também um `warning`, mesmo se o status for `stale`.
- Sem dado para responder, vem um 503. Lista vazia nunca quer dizer "não há fogo".
- Só o Brasil. Um fogo do outro lado da fronteira não é listado.
- Foco é calor visto por satélite. Não confirma incêndio, e um mesmo fogo pode aparecer mais de uma vez.
- O arquivo de 10 minutos não diz o município, então o Vigia o encontra nos limites do [IBGE](https://servicodados.ibge.gov.br/api/docs/malhas). Comparado ao município que o INPE dá para setembro de 2026 (777.214 pontos), acertou 99,53%. As diferenças ficam nas divisas.
- `biome` e `frp` vêm do arquivo diário e são `null` até ele trazer o foco.
- O Vigia não registra nem guarda quem perguntou. O limite de requisições conta os endereços em memória por um minuto.

**O Vigia não é serviço de emergência.** Ligue 193 (bombeiros) ou 199 (defesa civil).

## Plano

1. Fogo: o coletor do INPE, a busca por cidade e raio e a API HTTP. **Feito.**
2. Tremores, avisos de tempo, a consulta única "perto daqui" e o servidor MCP.
3. O mapa e a primeira versão pública.

A API é escrita em TypeScript com NestJS, o mapa com React e Vite. O visual está em [docs/design.md](docs/design.md), em inglês.

## Licença

O código é [MIT](LICENSE). Os dados de fogo são do INPE e os limites são do IBGE: dê o crédito a eles quando usar.

Feito pela [Apollyon](https://apollyoncorp.com).
