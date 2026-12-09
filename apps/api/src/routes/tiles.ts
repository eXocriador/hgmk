import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';

/**
 * OpenStreetMap raster tiles through our own cache, so players' browsers never call tile.openstreetmap.org
 * (OSM tile usage policy: a real User-Agent with contact, local caching, low volume, at most 2 connections).
 * A cached file's mtime is its expiry; a stale one is served when the upstream fails or the hourly budget is spent.
 */

const UPSTREAM = 'https://tile.openstreetmap.org';
const MAX_ZOOM = 19;
const MIN_TTL_S = 7 * 86_400;
const MAX_BYTES = 512 * 1024;
const PARALLEL = 2;
const PER_HOUR = 600;
/** TILE_CACHE_MAX_MB's default. */
export const TILE_CACHE_MAX_BYTES = 512 * 1024 * 1024;

/**
 * Keeps the tile cache under `maxBytes`: past it, the tiles that expire first (the oldest fetched) go until the
 * cache is at 90% of the cap. Returns what is left.
 */
export async function pruneTileCache(root: string, maxBytes: number): Promise<{ bytes: number; removed: number }> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  const files = (
    await Promise.all(
      entries
        .filter((e) => e.isFile() && e.name.endsWith('.png'))
        .map(async (e) => {
          const path = join(e.parentPath, e.name);
          const st = await stat(path).catch(() => null);
          return st ? { path, size: st.size, expires: st.mtimeMs } : null;
        }),
    )
  ).filter((f) => f !== null);
  let bytes = files.reduce((sum, f) => sum + f.size, 0);
  let removed = 0;
  if (bytes <= maxBytes) return { bytes, removed };
  const target = Math.floor(maxBytes * 0.9);
  for (const f of files.sort((a, b) => a.expires - b.expires)) {
    if (bytes <= target) break;
    await rm(f.path, { force: true });
    bytes -= f.size;
    removed++;
  }
  return { bytes, removed };
}

export function parseTile(z: string, x: string, file: string): { z: number; x: number; y: number } | null {
  const m = /^(\d{1,6})\.png$/.exec(file);
  if (!m || !/^\d{1,2}$/.test(z) || !/^\d{1,6}$/.test(x)) return null;
  const tile = { z: Number(z), x: Number(x), y: Number(m[1]) };
  const side = 2 ** tile.z;
  return tile.z <= MAX_ZOOM && tile.x < side && tile.y < side ? tile : null;
}

export function ttlSeconds(cacheControl: string | null): number {
  const age = Number(/max-age=(\d+)/.exec(cacheControl ?? '')?.[1] ?? 0);
  return Math.max(MIN_TTL_S, Number.isFinite(age) ? age : 0);
}

/** The OSM policy wants a way to reach the operator: the site URL, plus CONTACT_EMAIL when set. */
export function tileUserAgent(o: { version: string; siteUrl: string; contactEmail: string | null }): string {
  return `hgmk/${o.version} (+${o.siteUrl}${o.contactEmail ? `; ${o.contactEmail}` : ''})`;
}

export function tileRoutes(
  app: FastifyInstance,
  deps: {
    dataDir: string;
    version: string;
    siteUrl: string;
    contactEmail: string | null;
    /** TILE_CACHE_MAX_MB in bytes; default TILE_CACHE_MAX_BYTES. */
    cacheMaxBytes?: number;
    log: { warn: (msg: string, extra?: Record<string, unknown>) => void };
  },
) {
  const root = join(deps.dataDir, 'tiles');
  const userAgent = tileUserAgent(deps);
  const inflight = new Map<string, Promise<Buffer | null>>();
  let active = 0;
  const waiting: (() => void)[] = [];
  let hour = 0;
  let spent = 0;
  const cacheMax = deps.cacheMaxBytes ?? TILE_CACHE_MAX_BYTES;
  // Bytes on disk: read once by a full scan, then counted per write; a scan prunes when it passes the cap.
  let cached: number | null = null;
  let pruning: Promise<void> | null = null;

  function written(size: number): void {
    if (cached !== null) cached += size;
    if (pruning || (cached !== null && cached <= cacheMax)) return;
    pruning = pruneTileCache(root, cacheMax)
      .then(({ bytes, removed }) => {
        cached = bytes;
        if (removed) deps.log.warn('tile cache pruned', { removed, bytes });
      })
      .catch((error: unknown) => deps.log.warn('tile cache prune failed', { error: error instanceof Error ? error.message : String(error) }))
      .finally(() => {
        pruning = null;
      });
  }

  async function slot<T>(run: () => Promise<T>): Promise<T> {
    if (active >= PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await run();
    } finally {
      active--;
      waiting.shift()?.();
    }
  }

  function withinBudget(): boolean {
    const now = Math.floor(Date.now() / 3_600_000);
    if (now !== hour) [hour, spent] = [now, 0];
    return spent++ < PER_HOUR;
  }

  async function fetchTile(key: string, file: string): Promise<Buffer | null> {
    if (!withinBudget()) return null;
    try {
      const res = await slot(() => fetch(`${UPSTREAM}/${key}.png`, { headers: { 'User-Agent': userAgent }, signal: AbortSignal.timeout(8000) }));
      const length = Number(res.headers.get('content-length') ?? 0);
      if (!res.ok || length > MAX_BYTES || !res.headers.get('content-type')?.startsWith('image/png')) {
        deps.log.warn('tile upstream refused', { key, status: res.status });
        return null;
      }
      const body = Buffer.from(await res.arrayBuffer());
      if (body.length > MAX_BYTES) return null;
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, body);
      const expires = new Date(Date.now() + ttlSeconds(res.headers.get('cache-control')) * 1000);
      await utimes(tmp, new Date(), expires);
      await rename(tmp, file);
      written(body.length);
      return body;
    } catch (error) {
      deps.log.warn('tile upstream failed', { key, error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  app.get<{ Params: { z: string; x: string; file: string } }>('/tiles/:z/:x/:file', async (request, reply) => {
    const tile = parseTile(request.params.z, request.params.x, request.params.file);
    if (!tile) return reply.code(404).send();
    const key = `${tile.z}/${tile.x}/${tile.y}`;
    const file = join(root, `${key}.png`);
    const cached = await stat(file).catch(() => null);
    let body: Buffer | null = cached && cached.mtimeMs > Date.now() ? await readFile(file).catch(() => null) : null;
    if (!body) {
      let pending = inflight.get(key);
      if (!pending) {
        pending = fetchTile(key, file).finally(() => inflight.delete(key));
        inflight.set(key, pending);
      }
      body = (await pending) ?? (cached ? await readFile(file).catch(() => null) : null);
    }
    if (!body) return reply.code(503).header('Retry-After', '60').send();
    return reply.header('Cache-Control', 'public, max-age=86400').type('image/png').send(body);
  });

  /** Resolves when no pruning of the cache is running (tests). */
  return { settled: async () => void (await pruning) };
}
