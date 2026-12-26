# Vigia

[English](README.md)

Uma API, um servidor MCP e um mapa abertos que respondem a uma pergunta sobre o Brasil: **tem fogo, tremor ou aviso de tempo perto daqui?** Pergunte por cidade, ou por um ponto e um raio. Sem chave e sem cadastro.

**Estado:** acabou de começar. Nada roda ainda e não há endereço público. Este texto descreve o que está sendo feito, às claras, desde o primeiro commit.

## O que ele vai responder

| | Fonte | O que você recebe |
|---|---|---|
| Fogo | [INPE, Programa Queimadas](https://terrabrasilis.dpi.inpe.br/queimadas/portal/) | Focos de calor vistos por satélite, com distância, direção, município e hora |
| Tremores | [Centro de Sismologia da USP](https://www.moho.iag.usp.br/) | Tremores registrados no Brasil nos últimos 12 meses, inclusive os pequenos |
| Avisos de tempo | [INMET](https://avisos.inmet.gov.br/) | Avisos oficiais em vigor ou anunciados, e se citam granizo |

## Como ele trata o dado

- O Vigia consulta as fontes de tempos em tempos e responde da memória. Seu pedido nunca espera por elas.
- Toda resposta diz a idade do dado.
- Quando uma fonte cai, a resposta avisa. Lista vazia nunca quer dizer "não há fogo".
- Foco é calor visto por satélite. Não confirma incêndio, e um mesmo fogo pode aparecer mais de uma vez.
- Aviso é previsão de risco, não registro do que aconteceu.

**O Vigia não é serviço de emergência.** Ligue 193 (bombeiros) ou 199 (defesa civil).

## Plano

1. Fogo: o coletor do INPE, a busca por cidade e raio e a API HTTP.
2. Tremores, avisos de tempo, a consulta única "perto daqui" e o servidor MCP.
3. O mapa e a primeira versão pública.

A API é escrita em TypeScript com NestJS, o mapa com React e Vite. O visual está em [docs/design.md](docs/design.md), em inglês.

## Licença

O código é [MIT](LICENSE). Os dados são do INPE, da USP e do INMET: dê o crédito a eles quando usar.

Feito pela [Apollyon](https://apollyoncorp.com).
