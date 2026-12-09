import { isIPv6 } from 'node:net';

/**
 * The key a per-address limit counts by. An IPv4 address is itself; an IPv6 address is its /64, the block one
 * subscriber gets: counting single IPv6 addresses would give one client 2^64 fresh budgets. An IPv4-mapped IPv6
 * address (`::ffff:192.0.2.1`) is its IPv4 address.
 */
export function clientKey(ip: string | null | undefined): string {
  if (!ip) return 'unknown';
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!isIPv6(ip)) return ip;
  const [head = '', tail = ''] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right] : left;
  return `${groups
    .slice(0, 4)
    .map((g) => (Number.parseInt(g, 16) || 0).toString(16))
    .join(':')}::/64`;
}

/**
 * Keeps a limiter's map under `max` keys without forgetting everyone at once: expired entries go first, then the
 * oldest keys. Clearing the whole map would let one client with many addresses reset every other client's limit.
 */
export function trimLimits<V>(map: Map<string, V>, max: number, expired: (value: V) => boolean): void {
  if (map.size <= max) return;
  for (const [key, value] of map) if (expired(value)) map.delete(key);
  for (const key of map.keys()) {
    if (map.size <= max) break;
    map.delete(key);
  }
}
