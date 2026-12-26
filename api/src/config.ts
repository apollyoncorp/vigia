import { readFileSync } from 'node:fs';

export interface Config {
  port: number;
  host: string;
  /** Header that carries the real client address. Set it only behind a proxy that overwrites it. */
  clientIpHeader: string | null;
  requestsPerMinute: number;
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
  };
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
