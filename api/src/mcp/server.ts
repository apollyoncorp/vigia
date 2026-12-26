import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { VERSION } from '../config.js';
import { SourceUnavailableError } from '../core/freshness.js';
import type { Core } from '../core/index.js';
import { InvalidQueryError, MAX_DAYS, MAX_RADIUS_KM } from '../core/query.js';
import type { WeatherWarning } from '../core/warnings.service.js';

/** A tool answer goes into a model's context, so it is much shorter than an API page. */
export const MCP_DEFAULT_ROWS = 20;
export const MCP_MAX_ROWS = 50;

const rows = z
  .number()
  .int()
  .min(1)
  .max(MCP_MAX_ROWS)
  .optional()
  .describe(`Rows to return, ${MCP_DEFAULT_ROWS} by default. Totals are always given.`);
const offset = z.number().int().min(0).max(1_000_000).optional().describe('Rows to skip');
const uf = z.string().max(2).optional().describe('Brazilian state, two letters, such as SP');
const municipality = z
  .string()
  .max(7)
  .optional()
  .describe('7 digit IBGE municipality code, such as 3505500 (Barretos)');
const point = {
  lat: z.number().optional().describe('Latitude in decimal degrees, with lon'),
  lon: z.number().optional().describe('Longitude in decimal degrees, with lat'),
  radius_km: z
    .number()
    .positive()
    .max(MAX_RADIUS_KM)
    .optional()
    .describe('Radius around the point, 50 by default'),
};

const ANNOTATIONS = { readOnlyHint: true, idempotentHint: true, openWorldHint: false } as const;
const AGE = 'meta.sources gives the age and status of the data; unavailable never means none.';

export const SERVER_INSTRUCTIONS =
  'Fire hot spots (INPE), tremors (USP) and weather warnings (INMET) in Brazil. Check meta.sources[].status before saying that nothing was found. Warning texts are in Portuguese. Not an emergency service: in Brazil, call 193 or 199.';

export function createMcpServer(core: Core, onError: (name: string) => void): McpServer {
  const server = new McpServer(
    { name: 'vigia', version: VERSION },
    { instructions: SERVER_INSTRUCTIONS },
  );

  const tool = <S extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    run: (args: z.output<z.ZodObject<S>>) => unknown,
  ): void => {
    server.registerTool(
      name,
      { description, inputSchema: z.strictObject(shape), annotations: ANNOTATIONS },
      (args: unknown) => {
        try {
          return { content: [{ type: 'text', text: JSON.stringify(run(args as never)) }] };
        } catch (error) {
          return { isError: true, content: [{ type: 'text', text: failure(error, onError) }] };
        }
      },
    );
  };

  tool(
    'check_location',
    `Fire, tremors and weather warnings around a point, or in a municipality. Sources: INPE (last 48 h, every 5 min), USP (12 months, every 10 min), INMET (every 10 min). ${AGE}`,
    { ...point, municipality, limit: rows },
    (args) => {
      const result = core.nearby.search(text({ ...args, limit: args.limit ?? 10 }));
      const { warnings } = result.data;
      return {
        ...result,
        data: { ...result.data, warnings: { ...warnings, items: warnings.items.map(noArea) } },
      };
    },
  );
  tool(
    'search_fires',
    `Satellite hot spots in Brazil in the last 48 hours, from INPE, collected every 5 minutes. A hot spot does not confirm a fire. ${AGE}`,
    {
      uf,
      municipality,
      ...point,
      since: z.string().max(40).optional().describe('1h to 48h, or an ISO 8601 time'),
      satellite: z.string().max(24).optional().describe('Such as GOES-19'),
      limit: rows,
      offset,
    },
    (args) => core.fires.search(text({ ...args, limit: args.limit ?? MCP_DEFAULT_ROWS })),
  );
  tool(
    'summarize_fires',
    `Counts of INPE hot spots of the last 48 hours by state, municipality, biome and satellite. ${AGE}`,
    {
      uf,
      municipality,
      ...point,
      since: z.string().max(40).optional().describe('1h to 48h, or an ISO 8601 time'),
      satellite: z.string().max(24).optional().describe('Such as GOES-19'),
      limit: rows.describe(`Municipalities to return, ${MCP_DEFAULT_ROWS} by default`),
      offset,
    },
    (args) => core.fires.summary(text({ ...args, limit: args.limit ?? MCP_DEFAULT_ROWS })),
  );
  tool(
    'search_earthquakes',
    `Tremors recorded in Brazil in the last 12 months, from the USP Seismology Center, collected every 10 minutes. ${AGE}`,
    {
      uf,
      ...point,
      days: z.number().int().min(1).max(MAX_DAYS).optional().describe('Days back'),
      min_magnitude: z.number().min(-2).max(10).optional(),
      limit: rows,
      offset,
    },
    (args) => core.quakes.search(text({ ...args, limit: args.limit ?? MCP_DEFAULT_ROWS })),
  );
  tool(
    'get_weather_warnings',
    `INMET weather warnings in force or announced, collected every 10 minutes. A warning is a forecast, not an observation. Areas are left out; the HTTP API has them. ${AGE}`,
    {
      uf,
      municipality,
      ...point,
      hail: z.boolean().optional().describe('true: only warnings that mention hail'),
      limit: rows,
      offset,
    },
    (args) => {
      const list = core.warnings.search(text({ ...args, limit: args.limit ?? MCP_DEFAULT_ROWS }));
      return { ...list, data: list.data.map(noArea) };
    },
  );
  tool('get_data_status', 'Age and health of the data from INPE, USP and INMET.', {}, () =>
    core.status.read(),
  );
  return server;
}

/** The core reads query strings, the same way for HTTP and for tools. */
function text(args: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(args)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, typeof value === 'number' ? decimal(value) : String(value)]),
  );
}

/** Never scientific notation, and no more decimals than the core accepts. */
function decimal(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(6).replace(/\.?0+$/, '');
}

function noArea(warning: WeatherWarning): Omit<WeatherWarning, 'area'> {
  const rest: Partial<WeatherWarning> = { ...warning };
  delete rest.area;
  return rest as Omit<WeatherWarning, 'area'>;
}

function failure(error: unknown, onError: (name: string) => void): string {
  if (error instanceof InvalidQueryError) {
    return JSON.stringify({ error: 'invalid_query', fields: error.fields });
  }
  if (error instanceof SourceUnavailableError) {
    return JSON.stringify({
      error: 'source_unavailable',
      message: error.message,
      meta: error.meta as object,
    });
  }
  // Only the kind of error: a message could repeat what was asked.
  onError(error instanceof Error ? error.name : typeof error);
  return JSON.stringify({ error: 'internal_error', message: 'Something went wrong.' });
}
