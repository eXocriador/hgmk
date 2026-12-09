import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import type { MultipartFile } from '@fastify/multipart';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { valentine as m } from '../i18n/uk.js';
import { HttpError, notFound, parse, requireAdmin, uuidParam, type RouteDeps } from './context.js';
import { requirePlayer } from './players.js';
import { clientKey, trimLimits } from '../lib/client-key.js';
import { MEDIA_MAX, SNIFF_BYTES, mediaFile, sniff, valentineDir, stripImageFile, stripMp4File, type MediaKind, type Sniffed } from './media.js';

/**
 * The valentine box (14 February). Players drop valentines while the box is open; nothing is public: the
 * player sees their own, the admin moderates, and the projector feed (admin) carries approved ones with the
 * author only when signed. Media are admin-only files under data/valentines.
 */

const PER_HOUR = 10;
const PER_PLAYER = 30;
const IP_PER_HOUR = 120;
const MEDIA_TOTAL = 4 * 1024 * 1024 * 1024;

const CONTENT_TYPE: Record<string, string> = {
  jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', weba: 'audio/webm', wav: 'audio/wav', flac: 'audio/flac',
};

const fields = z.object({
  to: z.string().trim().max(60).transform((s) => s || null),
  body: z.string().trim().max(1000),
  anonymous: z.enum(['1', '0']).transform((s) => s === '1'),
  link: z
    .string()
    .trim()
    .max(500)
    .refine((s) => s === '' || /^https:\/\/[^\s/]+\.[^\s]+$/i.test(s), m.link)
    .transform((s) => s || null),
});

const boxBody = z.object({ opensAt: z.coerce.date().nullable(), closesAt: z.coerce.date().nullable() });
const statusBody = z.object({ status: z.enum(['pending', 'approved', 'hidden']) });

interface Row {
  id: string;
  to_name: string | null;
  body: string;
  anonymous: boolean;
  media_kind: MediaKind | null;
  media_size: string | null;
  link: string | null;
  status: 'pending' | 'approved' | 'hidden';
  created_at: Date;
  name: string;
  color: string;
  avatar: string;
}

const media = (r: Row) => (r.media_kind ? { kind: r.media_kind, size: Number(r.media_size), url: `/api/admin/valentines/${r.id}/media` } : null);

/** The projector's shape: an anonymous author is not in it at all. */
export const showItem = (r: Row) => ({
  id: r.id,
  to: r.to_name,
  body: r.body,
  from: r.anonymous ? null : { name: r.name, color: r.color, avatar: r.avatar },
  media: media(r),
  link: r.link,
});

const recent = new Map<string, number[]>();
function allow(key: string, max: number, now = Date.now()): boolean {
  const hits = (recent.get(key) ?? []).filter((t) => now - t < 3600_000);
  if (hits.length >= max) return false;
  hits.push(now);
  recent.delete(key);
  recent.set(key, hits);
  trimLimits(recent, 20_000, (old) => old.every((t) => now - t >= 3600_000));
  return true;
}
export const resetValentineLimits = () => recent.clear();

const SELECT = `SELECT v.id, v.to_name, v.body, v.anonymous, v.media_kind, v.media_size, v.link, v.status, v.created_at,
                       p.name, p.color, p.avatar
                FROM valentines v JOIN players p ON p.id = v.player_id`;

export async function boxState(deps: Pick<RouteDeps, 'pool'>) {
  const { rows } = await deps.pool.query<{ opens_at: Date | null; closes_at: Date | null; open: boolean; count: number }>(
    `SELECT opens_at, closes_at, coalesce(opens_at <= now() AND closes_at > now(), false) AS open,
            (SELECT count(*)::int FROM valentines WHERE status <> 'hidden') AS count
     FROM valentine_box WHERE id = 1`,
  );
  const r = rows[0];
  return { opensAt: r?.opens_at ?? null, closesAt: r?.closes_at ?? null, open: r?.open ?? false, count: r?.count ?? 0 };
}

/** Streams the upload to a temp file, typed by its first bytes and capped by that type's size. */
async function saveUpload(file: MultipartFile, tmp: string): Promise<Sniffed & { size: number }> {
  const out = createWriteStream(tmp, { mode: 0o640 });
  let head = Buffer.alloc(0);
  let found: Sniffed | null = null;
  let size = 0;
  const write = async (chunk: Buffer) => {
    if (!out.write(chunk)) await once(out, 'drain');
  };
  try {
    for await (const chunk of file.file as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (!found) {
        head = Buffer.concat([head, chunk]);
        if (head.length < SNIFF_BYTES) continue;
        found = sniff(head, file.mimetype);
        if (!found) throw new HttpError(415, 'bad-type', m.badType);
        if (size > MEDIA_MAX[found.kind]) throw new HttpError(413, 'too-large', m.tooLarge(MEDIA_MAX[found.kind] / 1048576));
        await write(head);
        continue;
      }
      if (size > MEDIA_MAX[found.kind]) throw new HttpError(413, 'too-large', m.tooLarge(MEDIA_MAX[found.kind] / 1048576));
      await write(chunk);
    }
    if (file.file.truncated) throw new HttpError(413, 'too-large', m.tooLarge(MEDIA_MAX.video / 1048576));
    if (!found) {
      found = sniff(head, file.mimetype);
      if (!found) throw new HttpError(415, 'bad-type', m.badType);
      await write(head);
    }
    out.end();
    await once(out, 'finish');
    return { ...found, size };
  } catch (error) {
    out.destroy();
    throw error;
  }
}

/** Range-aware file reply: video and audio seek on the projector. */
async function sendMedia(request: FastifyRequest, reply: FastifyReply, path: string, type: string) {
  const { size } = await stat(path).catch(() => {
    throw notFound();
  });
  reply.header('content-type', type).header('accept-ranges', 'bytes').header('cache-control', 'private, max-age=3600').header('x-content-type-options', 'nosniff');
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return reply.code(416).header('content-range', `bytes */${size}`).send();
    return reply
      .code(206)
      .header('content-range', `bytes ${start}-${end}/${size}`)
      .header('content-length', end - start + 1)
      .send(createReadStream(path, { start, end }));
  }
  return reply.header('content-length', size).send(createReadStream(path));
}

export function valentineRoutes(app: FastifyInstance, deps: RouteDeps) {
  const { pool } = deps;
  const dir = valentineDir(deps.dataDir);

  app.get('/api/valentines', async (request) => {
    const [box, player] = await Promise.all([boxState(deps), deps.player(request)]);
    const mine = player
      ? (
          await pool.query<Row>(`${SELECT} WHERE v.player_id = $1 ORDER BY v.created_at DESC`, [player.id])
        ).rows.map((r) => ({ id: r.id, to: r.to_name, body: r.body, anonymous: r.anonymous, media: r.media_kind ? { kind: r.media_kind, size: Number(r.media_size) } : null, link: r.link, status: r.status, createdAt: r.created_at }))
      : [];
    return { box: { opensAt: box.opensAt, closesAt: box.closesAt, open: box.open }, mine };
  });

  app.post('/api/valentines', async (request) => {
    const player = await requirePlayer(deps, request);
    if (!(await boxState(deps)).open) throw new HttpError(403, 'closed', m.closed);
    const { rows: counts } = await pool.query<{ mine: number; bytes: string }>(
      `SELECT (SELECT count(*)::int FROM valentines WHERE player_id = $1) AS mine,
              (SELECT coalesce(sum(media_size), 0) FROM valentines) AS bytes`,
      [player.id],
    );
    if (counts[0]!.mine >= PER_PLAYER) throw new HttpError(429, 'too-many', m.cap(PER_PLAYER));
    if (!allow(`p:${player.id}`, PER_HOUR) || !allow(`ip:${clientKey(request.ip)}`, IP_PER_HOUR)) throw new HttpError(429, 'too-many', m.tooMany);

    const id = randomUUID();
    const tmp = join(dir, `.${id}.part`);
    const raw: Record<string, string> = { to: '', body: '', anonymous: '1', link: '' };
    let file: (Sniffed & { size: number }) | null = null;
    try {
      if (request.isMultipart()) {
        await mkdir(dir, { recursive: true });
        for await (const part of request.parts({ limits: { fileSize: MEDIA_MAX.video, files: 1, fields: 6, fieldSize: 4000 } })) {
          if (part.type === 'file') {
            if (file) continue;
            if (Number(counts[0]!.bytes) > MEDIA_TOTAL) throw new HttpError(413, 'full', m.full);
            file = await saveUpload(part, tmp);
          } else if (part.fieldname in raw) raw[part.fieldname] = String(part.value);
        }
      } else for (const [k, v] of Object.entries((request.body ?? {}) as Record<string, unknown>)) if (k in raw) raw[k] = typeof v === 'boolean' ? (v ? '1' : '0') : String(v);
      const b = parse(fields, raw);
      if (!b.body && !b.link && !file) throw new HttpError(400, 'invalid', m.empty);
      if (file) {
        const path = mediaFile(deps.dataDir, id, file.ext);
        if (file.kind === 'image') await stripImageFile(tmp, file.ext);
        else if (file.ext === 'mp4' || file.ext === 'm4a') await stripMp4File(tmp);
        await rename(tmp, path);
        file.size = (await stat(path)).size;
      }
      await pool.query(
        `INSERT INTO valentines (id, player_id, to_name, body, anonymous, media_kind, media_ext, media_size, link)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [id, player.id, b.to, b.body, b.anonymous, file?.kind ?? null, file?.ext ?? null, file?.size ?? null, b.link],
      );
      return { id };
    } catch (error) {
      if (file) await rm(mediaFile(deps.dataDir, id, file.ext), { force: true });
      throw error;
    } finally {
      await rm(tmp, { force: true });
    }
  });

  /** Withdraw: the player's own, while the box is open. */
  app.delete('/api/valentines/:id', async (request) => {
    const player = await requirePlayer(deps, request);
    const id = uuidParam((request.params as { id: string }).id);
    if (!(await boxState(deps)).open) throw new HttpError(403, 'closed', m.closed);
    const { rows } = await pool.query<{ media_ext: string | null }>('DELETE FROM valentines WHERE id = $1 AND player_id = $2 RETURNING media_ext', [id, player.id]);
    if (!rows[0]) throw notFound(m.notYours);
    if (rows[0].media_ext) await rm(mediaFile(deps.dataDir, id, rows[0].media_ext), { force: true });
    return { ok: true };
  });

  app.get('/api/admin/valentines', async (request) => {
    await requireAdmin(deps, request);
    const [box, list, counts] = await Promise.all([
      boxState(deps),
      pool.query<Row>(`${SELECT} ORDER BY v.created_at`),
      pool.query<{ status: string; n: number }>('SELECT status, count(*)::int AS n FROM valentines GROUP BY status'),
    ]);
    return {
      box,
      counts: Object.fromEntries(counts.rows.map((r) => [r.status, r.n])),
      valentines: list.rows.map((r) => ({
        id: r.id,
        to: r.to_name,
        body: r.body,
        anonymous: r.anonymous,
        author: { name: r.name, color: r.color, avatar: r.avatar },
        media: media(r),
        link: r.link,
        status: r.status,
        createdAt: r.created_at,
      })),
    };
  });

  app.get('/api/admin/valentines/show', async (request) => {
    await requireAdmin(deps, request);
    const { rows } = await pool.query<Row>(`${SELECT} WHERE v.status = 'approved' ORDER BY v.created_at`);
    return { valentines: rows.map(showItem) };
  });

  app.put('/api/admin/valentines/box', async (request) => {
    await requireAdmin(deps, request);
    const b = parse(boxBody, request.body);
    if (b.opensAt && b.closesAt && b.closesAt <= b.opensAt) throw new HttpError(400, 'invalid', m.dates);
    await pool.query('UPDATE valentine_box SET opens_at = $1, closes_at = $2, updated_at = now() WHERE id = 1', [b.opensAt, b.closesAt]);
    return { box: await boxState(deps) };
  });

  app.put('/api/admin/valentines/:id/status', async (request) => {
    await requireAdmin(deps, request);
    const b = parse(statusBody, request.body);
    const { rowCount } = await pool.query('UPDATE valentines SET status = $2, reviewed_at = now() WHERE id = $1', [
      uuidParam((request.params as { id: string }).id),
      b.status,
    ]);
    if (!rowCount) throw notFound();
    return { ok: true };
  });

  app.delete('/api/admin/valentines/:id', async (request) => {
    await requireAdmin(deps, request);
    const id = uuidParam((request.params as { id: string }).id);
    const { rows } = await pool.query<{ media_ext: string | null }>('DELETE FROM valentines WHERE id = $1 RETURNING media_ext', [id]);
    if (rows[0]?.media_ext) await rm(mediaFile(deps.dataDir, id, rows[0].media_ext), { force: true });
    return { ok: true };
  });

  app.get('/api/admin/valentines/:id/media', async (request, reply) => {
    await requireAdmin(deps, request);
    const id = uuidParam((request.params as { id: string }).id);
    const { rows } = await pool.query<{ media_ext: string | null }>('SELECT media_ext FROM valentines WHERE id = $1', [id]);
    const ext = rows[0]?.media_ext;
    if (!ext) throw notFound();
    return sendMedia(request, reply, mediaFile(deps.dataDir, id, ext), CONTENT_TYPE[ext] ?? 'application/octet-stream');
  });
}
