import { mkdirSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseTile, pruneTileCache, tileRoutes, tileUserAgent, ttlSeconds } from './tiles.js';

const KB = 1024;
const png = (size: number) => Buffer.alloc(size, 1);
const tilesIn = (root: string) => readdirSync(root, { recursive: true }).filter((f) => String(f).endsWith('.png')).map(String).sort();

describe('map tiles', () => {
  it('reads only real tile coordinates', () => {
    expect(parseTile('5', '18', '11.png')).toEqual({ z: 5, x: 18, y: 11 });
    expect(parseTile('0', '0', '0.png')).toEqual({ z: 0, x: 0, y: 0 });
    for (const [z, x, f] of [['5', '32', '0.png'], ['5', '0', '32.png'], ['20', '0', '0.png'], ['5', '1', '1.jpg'], ['5', '-1', '1.png'], ['5', '1', '..%2f1.png'], ['a', '1', '1.png']])
      expect(parseTile(z!, x!, f!), `${z}/${x}/${f}`).toBeNull();
  });

  it('keeps a tile at least a week, longer when the upstream says so', () => {
    expect(ttlSeconds(null)).toBe(7 * 86_400);
    expect(ttlSeconds('max-age=3600')).toBe(7 * 86_400);
    expect(ttlSeconds('public, max-age=1209600')).toBe(1_209_600);
  });

  it('names the site and the contact address in the User-Agent', () => {
    expect(tileUserAgent({ version: 'abc', siteUrl: 'https://portal.example.com', contactEmail: 'ops@example.com' })).toBe(
      'hgmk/abc (+https://portal.example.com; ops@example.com)',
    );
    expect(tileUserAgent({ version: 'abc', siteUrl: 'https://portal.example.com', contactEmail: null })).toBe('hgmk/abc (+https://portal.example.com)');
  });

  it('prunes the tiles that expire first once the cache passes its cap', async () => {
    const root = mkdtempSync(join(tmpdir(), 'hgmk-tiles-'));
    const now = Date.now() / 1000;
    for (const [i, name] of ['5/1/1.png', '5/1/2.png', '5/2/1.png', '6/1/1.png'].entries()) {
      const file = join(root, name);
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, png(10 * KB));
      utimesSync(file, now, now + 86_400 * (i + 1));
    }
    expect(await pruneTileCache(root, 40 * KB)).toEqual({ bytes: 40 * KB, removed: 0 });
    // 40 KB over a 30 KB cap: down to 90% of it, earliest expiry first.
    expect(await pruneTileCache(root, 30 * KB)).toEqual({ bytes: 20 * KB, removed: 2 });
    expect(tilesIn(root)).toEqual(['5/2/1.png', '6/1/1.png']);
    expect(await pruneTileCache(join(root, 'missing'), KB)).toEqual({ bytes: 0, removed: 0 });
  });
});

describe('the tile route', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the cache on disk under cacheMaxBytes as tiles arrive', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'hgmk-tiles-'));
    vi.stubGlobal('fetch', async () => new Response(png(10 * KB), { headers: { 'content-type': 'image/png', 'cache-control': 'max-age=0' } }));
    const app = Fastify();
    const tiles = tileRoutes(app, { dataDir, version: 't', siteUrl: 'http://localhost:3000', contactEmail: null, cacheMaxBytes: 25 * KB, log: { warn() {} } });
    for (const y of [1, 2, 3, 4]) {
      expect((await app.inject({ method: 'GET', url: `/tiles/5/1/${y}.png` })).statusCode).toBe(200);
      await tiles.settled();
    }
    expect(tilesIn(join(dataDir, 'tiles')).length, 'two 10 KB tiles under a 25 KB cap').toBe(2);
    await app.close();
  });
});
