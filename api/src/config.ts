import { readFileSync } from 'node:fs';

export interface Config {
  port: number;
  host: string;
  /** Header that carries the real client address. Set it only behind a proxy that overwrites it. */
  clientIpHeader: string | null;
  requestsPerMinute: number;
  /** Host names, besides localhost, under which /mcp is served. */
  mcpAllowedHosts: string[];
  /** Host names, besides those, of web pages that may call /mcp from a browser. */
  mcpAllowedOrigins: string[];
}

export const VERSION = (
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  }
).version;

export const USER_AGENT = `vigia/${VERSION} (+https://github.com/apollyoncorp/vigia)`;

export function readConfig(env: NodeJS.ProcessEnv): Config {
  const header = env['CLIENT_IP_HEADER']?.trim().toLowerCase();
  if (header && !/^[a-z0-9-]{1,64}$/.test(header)) {
    throw new Error('CLIENT_IP_HEADER must be a header name, for example cf-connecting-ip');
  }
  return {
    port: readInteger(env, 'PORT', 3000, 0, 65_535),
    host: env['HOST'] || '0.0.0.0',
    clientIpHeader: header || null,
    requestsPerMinute: readInteger(env, 'RATE_LIMIT_PER_MINUTE', 120, 1, 1_000_000),
    mcpAllowedHosts: readNames(env, 'MCP_ALLOWED_HOSTS'),
    mcpAllowedOrigins: readNames(env, 'MCP_ALLOWED_ORIGINS'),
  };
}

function readNames(env: NodeJS.ProcessEnv, name: string): string[] {
  const values = (env[name] ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  if (values.some((value) => !/^[a-z0-9.-]{1,253}$/.test(value))) {
    throw new Error(`${name} must be host names without port, separated by commas`);
  }
  return values;
}

function readInteger(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const text = env[name];
  if (text === undefined || text === '') return fallback;
  const value = Number(text);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}`);
  }
  return value;
}
