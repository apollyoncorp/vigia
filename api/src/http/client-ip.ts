import { isIP } from 'node:net';

export interface RequestAddress {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string | undefined };
}

/**
 * The key a client is rate limited by. No header is believed unless the operator names one,
 * and then only its last value, which is the one the trusted proxy wrote.
 */
export function clientKey(request: RequestAddress, trustedHeader: string | null): string {
  if (trustedHeader) {
    const raw = request.headers[trustedHeader];
    const last = (Array.isArray(raw) ? raw.at(-1) : raw)?.split(',').at(-1)?.trim();
    if (last && isIP(last)) return normalise(last);
  }
  return normalise(request.socket.remoteAddress ?? 'unknown');
}

/** An IPv6 user usually holds a whole /64, so that is what is counted. */
function normalise(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return mapped[1] as string;
  if (isIP(address) !== 6) return address;
  const [head = '', tail] = address.toLowerCase().split('%')[0]!.split('::');
  const left = head === '' ? [] : head.split(':');
  const right = !tail ? [] : tail.split(':');
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(zeros).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => parseInt(g, 16).toString(16))
    .join(':')}::/64`;
}
