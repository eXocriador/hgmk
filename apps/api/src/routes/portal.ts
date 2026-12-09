import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createWriteStream } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { HttpError, notFound, parse, requireAdmin, uuidParam, type RouteDeps } from './context.js';
import { localDate } from './league.js';
import { portal as m } from '../i18n/uk.js';

/**
 * Portal around the Arena: announcements, events (with .ics), guide, materials.
 * Admin writes; anyone reads without sign-in, so files (question images and
 * materials) are public too.
 */

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
export const IMAGE_MAX = 5 * 1024 * 1024;
export const FILE_MAX = 30 * 1024 * 1024;

const postBody = z.object({
  title: z.string().trim().min(1, m.headingRequired).max(200),
  body: z.string().max(20_000),
  pinned: z.boolean().default(false),
});

const eventBody = z.object({
  title: z.string().trim().min(1, m.titleRequired).max(200),
  description: z.string().max(5000).default(''),
  place: z.string().trim().max(200).nullable().default(null),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable().default(null),
});

const pageBody = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,60}$/, m.slug),
  title: z.string().trim().min(1).max(200),
  body: z.string().max(50_000),
  sort: z.number().int().default(0),
});

export const materialBody = z.object({
  specialty: z.string().trim().min(1).max(120),
  course: z.number().int().min(1).max(4),
  subject: z.string().trim().min(1).max(160),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).default(''),
  fileId: z.string().uuid().nullable().default(null),
  url: z.string().url().max(1000).regex(/^https?:\/\//i, m.linkScheme).nullable().default(null),
});

/** RFC 5545: text escaping and line folding at 75 octets. */
function icsText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
function icsFold(line: string): string {
  const bytes = Buffer.from(line, 'utf8');
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let start = 0;
  while (start < bytes.length) {
    let end = Math.min(start + (start === 0 ? 75 : 74), bytes.length);
    // don't cut a UTF-8 character in half
    while (end < bytes.length && (bytes[end]! & 0xc0) === 0x80) end--;
    parts.push((start === 0 ? '' : ' ') + bytes.subarray(start, end).toString('utf8'));
    start = end;
  }
  return parts.join('\r\n');
}
const localDay = (d: Date) => localDate(d).replace(/-/g, '');
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function eventsToIcs(
  events: { id: string; title: string; description: string; place: string | null; starts_at: Date; ends_at: Date | null; updated_at: Date; dates?: string }[],
  host: string,
  calendarName: string,
): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hgmk//uk', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(calendarName)}`];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@${host}`,
      `DTSTAMP:${icsDate(e.updated_at)}`,
      ...(e.dates && e.dates !== 'time'
        ? // A whole day, deadline or month: all-day dates; DTEND is exclusive, the day after.
          [`DTSTART;VALUE=DATE:${localDay(e.starts_at)}`, `DTEND;VALUE=DATE:${localDay(new Date((e.ends_at ?? e.starts_at).getTime() + 1000))}`]
        : [`DTSTART:${icsDate(e.starts_at)}`, `DTEND:${icsDate(e.ends_at ?? new Date(e.starts_at.getTime() + 3600_000))}`]),
      `SUMMARY:${icsText(e.title)}`,
      ...(e.description ? [`DESCRIPTION:${icsText(e.description)}`] : []),
      ...(e.place ? [`LOCATION:${icsText(e.place)}`] : []),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

export function portalRoutes(app: FastifyInstance, deps: RouteDeps, site: { host: string; calendarName: string }) {
  const { pool } = deps;
  const filesDir = join(deps.dataDir, 'files');

  app.get('/api/posts', async (_request) => {
    const { rows } = await pool.query(
      'SELECT id, title, body, pinned, published_at, updated_at FROM posts ORDER BY pinned DESC, published_at DESC LIMIT 100',
    );
    return { posts: rows };
  });

  app.post('/api/admin/posts', async (request) => {
    const p = await requireAdmin(deps, request);
    const b = parse(postBody, request.body);
    const { rows } = await pool.query<{ id: string }>(
      'INSERT INTO posts (title, body, pinned, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
      [b.title, b.body, b.pinned, p.userId],
    );
    return { id: rows[0]!.id };
  });

  app.put('/api/admin/posts/:id', async (request) => {
    await requireAdmin(deps, request);
    const b = parse(postBody, request.body);
    const { rowCount } = await pool.query('UPDATE posts SET title = $2, body = $3, pinned = $4, updated_at = now() WHERE id = $1', [
      uuidParam((request.params as { id: string }).id),
      b.title,
      b.body,
      b.pinned,
    ]);
    if (!rowCount) throw notFound();
    return { ok: true };
  });

  app.delete('/api/admin/posts/:id', async (request) => {
    await requireAdmin(deps, request);
    await pool.query('DELETE FROM posts WHERE id = $1', [uuidParam((request.params as { id: string }).id)]);
    return { ok: true };
  });

  app.get('/api/events', async (request) => {
    const past = (request.query as { past?: string }).past === '1';
    const { rows } = await pool.query(
      past
        ? `SELECT * FROM events WHERE coalesce(ends_at, starts_at) < now() ORDER BY starts_at DESC LIMIT 100`
        : `SELECT * FROM events WHERE coalesce(ends_at, starts_at + interval '2 hours') >= now() ORDER BY starts_at LIMIT 100`,
    );
    return { events: rows };
  });

  app.get('/api/events.ics', async (request, reply) => {
    const { rows } = await pool.query(`SELECT * FROM events WHERE starts_at > now() - interval '30 days' ORDER BY starts_at`);
    return reply
      .header('content-type', 'text/calendar; charset=utf-8')
      .header('content-disposition', 'attachment; filename="hgmk-events.ics"')
      .send(eventsToIcs(rows, site.host, site.calendarName));
  });

  app.post('/api/admin/events', async (request) => {
    await requireAdmin(deps, request);
    const b = parse(eventBody, request.body);
    const { rows } = await pool.query<{ id: string }>(
      'INSERT INTO events (title, description, place, starts_at, ends_at) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [b.title, b.description, b.place, b.startsAt, b.endsAt],
    );
    return { id: rows[0]!.id };
  });

  app.put('/api/admin/events/:id', async (request) => {
    await requireAdmin(deps, request);
    const b = parse(eventBody, request.body);
    const { rowCount } = await pool.query(
      'UPDATE events SET title = $2, description = $3, place = $4, starts_at = $5, ends_at = $6, updated_at = now() WHERE id = $1',
      [uuidParam((request.params as { id: string }).id), b.title, b.description, b.place, b.startsAt, b.endsAt],
    );
    if (!rowCount) throw notFound();
    return { ok: true };
  });

  app.delete('/api/admin/events/:id', async (request) => {
    await requireAdmin(deps, request);
    await pool.query('DELETE FROM events WHERE id = $1', [uuidParam((request.params as { id: string }).id)]);
    return { ok: true };
  });

  app.get('/api/pages', async (_request) => {
    const { rows } = await pool.query('SELECT slug, title, sort, updated_at FROM pages ORDER BY sort, title');
    return { pages: rows };
  });

  app.get('/api/pages/:slug', async (request) => {
    const { rows } = await pool.query('SELECT slug, title, body, sort, updated_at FROM pages WHERE slug = $1', [
      String((request.params as { slug: string }).slug),
    ]);
    if (!rows[0]) throw notFound(m.pageNotFound);
    return { page: rows[0] };
  });

  app.put('/api/admin/pages/:slug', async (request) => {
    await requireAdmin(deps, request);
    const b = parse(pageBody, request.body);
    const old = String((request.params as { slug: string }).slug);
    await pool.query(
      `INSERT INTO pages (slug, title, body, sort) VALUES ($1, $2, $3, $4)
       ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, sort = EXCLUDED.sort, updated_at = now()`,
      [b.slug, b.title, b.body, b.sort],
    );
    if (old !== b.slug) await pool.query('DELETE FROM pages WHERE slug = $1', [old]);
    return { ok: true };
  });

  app.delete('/api/admin/pages/:slug', async (request) => {
    await requireAdmin(deps, request);
    await pool.query('DELETE FROM pages WHERE slug = $1', [String((request.params as { slug: string }).slug)]);
    return { ok: true };
  });

  app.get('/api/materials', async (_request) => {
    const { rows } = await pool.query(
      `SELECT m.id, m.specialty, m.course, m.subject, m.title, m.description, m.url, m.created_at,
              f.id AS file_id, f.name AS file_name, f.size AS file_size
       FROM materials m LEFT JOIN files f ON f.id = m.file_id
       ORDER BY m.specialty, m.course, m.subject, m.title`,
    );
    return { materials: rows };
  });

  app.post('/api/admin/materials', async (request) => {
    const p = await requireAdmin(deps, request);
    const b = parse(materialBody, request.body);
    if (!b.fileId && !b.url) throw new HttpError(400, 'invalid', m.fileOrLink);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO materials (specialty, course, subject, title, description, file_id, url, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [b.specialty, b.course, b.subject, b.title, b.description, b.fileId, b.url, p.userId],
    );
    return { id: rows[0]!.id };
  });

  app.delete('/api/admin/materials/:id', async (request) => {
    await requireAdmin(deps, request);
    const id = uuidParam((request.params as { id: string }).id);
    const { rows } = await pool.query<{ file_id: string | null }>('DELETE FROM materials WHERE id = $1 RETURNING file_id', [id]);
    const fileId = rows[0]?.file_id;
    if (fileId) {
      await pool.query('DELETE FROM files WHERE id = $1', [fileId]);
      await rm(join(filesDir, fileId), { force: true });
    }
    return { ok: true };
  });

  /** Upload: `?kind=image` is a public image (<=5 MB), otherwise a material (<=30 MB). */
  app.post('/api/admin/files', async (request) => {
    const p = await requireAdmin(deps, request);
    const image = (request.query as { kind?: string }).kind === 'image';
    const file = await request.file({ limits: { fileSize: image ? IMAGE_MAX : FILE_MAX, files: 1 } });
    if (!file) throw new HttpError(400, 'invalid', m.noFile);
    if (image && !IMAGE_TYPES.has(file.mimetype)) throw new HttpError(400, 'invalid', m.imageTypes);
    await mkdir(filesDir, { recursive: true });
    const id = randomUUID();
    const tmp = join(filesDir, `.${id}.part`);
    try {
      await pipeline(file.file, createWriteStream(tmp, { mode: 0o640 }));
      if (file.file.truncated) throw new HttpError(413, 'too-large', m.tooLarge(image ? 5 : 30));
      const { size } = await stat(tmp);
      await rename(tmp, join(filesDir, id));
      const name = file.filename.replace(/[\\/\r\n"]/g, '_').slice(0, 200) || 'file';
      await pool.query('INSERT INTO files (id, name, mime, size, public, created_by) VALUES ($1, $2, $3, $4, $5, $6)', [
        id,
        name,
        file.mimetype,
        size,
        true,
        p.userId,
      ]);
      return { id, url: `/api/files/${id}`, name, size };
    } finally {
      await rm(tmp, { force: true });
    }
  });

  app.get('/api/files/:id', async (request, reply) => {
    const id = uuidParam((request.params as { id: string }).id);
    const { rows } = await pool.query<{ name: string; mime: string; size: string; public: boolean }>(
      'SELECT name, mime, size, public FROM files WHERE id = $1',
      [id],
    );
    const f = rows[0];
    if (!f) throw notFound(m.fileNotFound);
    const inline = IMAGE_TYPES.has(f.mime) || f.mime === 'application/pdf';
    return reply
      .header('content-type', f.mime)
      .header('content-length', f.size)
      .header('x-content-type-options', 'nosniff')
      .header('cache-control', f.public ? 'public, max-age=31536000, immutable' : 'private, max-age=3600')
      .header('content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`)
      .send(createReadStream(join(filesDir, id)));
  });
}
