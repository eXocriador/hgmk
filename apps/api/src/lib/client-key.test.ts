import { describe, expect, it } from 'vitest';
import { allowCreate } from '../routes/players.js';
import { clientKey, trimLimits } from './client-key.js';

describe('per-address limits', () => {
  it('count an IPv6 client by its /64 and an IPv4 client by its address', () => {
    expect(clientKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(clientKey('2001:db8:1:2:ffff:ffff:ffff:ffff')).toBe('2001:db8:1:2::/64');
    expect(clientKey('2001:db8::7')).toBe('2001:db8:0:0::/64');
    expect(clientKey('::1')).toBe('0:0:0:0::/64');
    expect(clientKey('::ffff:192.0.2.7')).toBe('192.0.2.7');
    expect(clientKey('192.0.2.7')).toBe('192.0.2.7');
    expect(clientKey(null)).toBe('unknown');
  });

  it('give fresh addresses of one /64 no fresh budget for new profiles', () => {
    const now = 1_000_000;
    let allowed = 0;
    for (let i = 0; i < 400; i++) if (allowCreate(`2001:db8:9:9::${i.toString(16)}`, now)) allowed++;
    expect(allowed).toBe(300);
    expect(allowCreate('2001:db8:9:a::1', now)).toBe(true);
  });

  it('trim the expired and then the oldest keys, never everyone at once', () => {
    const map = new Map<string, number>([
      ['old', 0],
      ['a', 5],
      ['b', 5],
      ['c', 5],
    ]);
    trimLimits(map, 2, (v) => v === 0);
    expect([...map.keys()]).toEqual(['b', 'c']);
    trimLimits(map, 2, () => true);
    expect(map.size).toBe(2);
  });
});
