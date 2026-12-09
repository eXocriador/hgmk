import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { namer, parse, type RouteDeps } from './context.js';
import { requirePlayer } from './players.js';
import { seasonStart } from './arena.js';
import { defaultSite, type League } from '../site.js';
import { league as m } from '../i18n/uk.js';

/**
 * Forecasters' league. Daily, everyone forecasts the weather of the site's city (site config `league`) for
 * TOMORROW (until midnight in its time zone): max/min temperature, precipitation yes/no, max wind.
 * Actuals are Open-Meteo daily values (no key), fetched hourly for past days.
 * Up to 30 points a day:
 *   max and min temperature: 10 − 2·|error °C|, floor 0  (10 each)
 *   precipitation yes/no (threshold 0.5 mm): 5 for a hit
 *   wind: 5 − |error m/s|, floor 0
 */

export const RAIN_MM = 0.5;

/** The league's city and time zone; set once at start from the site config. */
let league: League = defaultSite().league;
let dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: league.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });

export function configureLeague(next: League): void {
  league = next;
  dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: next.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
}

export const leagueTimezone = (): string => league.timezone;

/** Calendar date in the league's time zone, `YYYY-MM-DD`. */
export function localDate(at: Date, plusDays = 0): string {
  return dayFormat.format(new Date(at.getTime() + plusDays * 86_400_000));
}

export interface DayPoints {
  tMax: number;
  tMin: number;
  rain: number;
  wind: number;
  total: number;
}

export function dayPoints(
  f: { t_max: number; t_min: number; rain: boolean; wind_max: number },
  o: { t_max: number; t_min: number; precip_mm: number; wind_max: number },
): DayPoints {
  const temp = (err: number) => Math.max(0, 10 - 2 * Math.abs(err));
  const tMax = temp(f.t_max - o.t_max);
  const tMin = temp(f.t_min - o.t_min);
  const rain = f.rain === o.precip_mm >= RAIN_MM ? 5 : 0;
  const wind = Math.max(0, 5 - Math.abs(f.wind_max - o.wind_max));
  const round = (x: number) => Math.round(x * 10) / 10;
  return { tMax: round(tMax), tMin: round(tMin), rain, wind: round(wind), total: round(tMax + tMin + rain + wind) };
}

/** Same in SQL for season tables. Aliases: f = forecasts, o = observations. */
const POINTS_SQL = `(greatest(0, 10 - 2 * abs(f.t_max - o.t_max)) + greatest(0, 10 - 2 * abs(f.t_min - o.t_min))
  + CASE WHEN f.rain = (o.precip_mm >= ${RAIN_MM}) THEN 5 ELSE 0 END + greatest(0, 5 - abs(f.wind_max - o.wind_max)))`;

const forecastBody = z
  .object({
    tMax: z.number().min(-40).max(50),
    tMin: z.number().min(-40).max(50),
    rain: z.boolean(),
    windMax: z.number().min(0).max(60),
  })
  .refine((f) => f.tMin <= f.tMax, { message: m.minAboveMax });

interface OpenMeteoDaily {
  current?: { time: string; temperature_2m: number; weather_code: number; wind_speed_10m: number };
  daily?: {
    time: string[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    precipitation_sum: (number | null)[];
    wind_speed_10m_max: (number | null)[];
  };
}

/** Current weather of the league's city for home; refreshed by the same hourly fetch. */
export interface CurrentWeather {
  at: string;
  temp: number;
  code: number;
  wind: number;
}
let current: CurrentWeather | null = null;
export const currentWeather = () => current;

/**
 * Actuals for the past 7 days; today isn't over, so it's not stored.
 * Tomorrow's forecast is skipped on purpose: it would be copied into the league.
 */
export async function fetchObservations(deps: RouteDeps, fetchImpl: typeof fetch = fetch): Promise<number> {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(league.latitude),
    longitude: String(league.longitude),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max',
    current: 'temperature_2m,weather_code,wind_speed_10m',
    wind_speed_unit: 'ms',
    timezone: league.timezone,
    past_days: '7',
    forecast_days: '1',
  }).toString();
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`open-meteo ${response.status}`);
  const body = (await response.json()) as OpenMeteoDaily;
  if (body.current) {
    const c = body.current;
    current = { at: c.time, temp: c.temperature_2m, code: c.weather_code, wind: c.wind_speed_10m };
  }
  const d = body.daily;
  if (!d) throw new Error('open-meteo: no daily block');
  const today = localDate(new Date());
  let written = 0;
  for (const [i, day] of d.time.entries()) {
    if (day >= today) continue;
    const tMax = d.temperature_2m_max[i];
    const tMin = d.temperature_2m_min[i];
    const precip = d.precipitation_sum[i];
    const wind = d.wind_speed_10m_max[i];
    if (tMax == null || tMin == null || precip == null || wind == null) continue;
    await deps.pool.query(
      `INSERT INTO observations (day, t_max, t_min, precip_mm, wind_max) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (day) DO UPDATE SET t_max = EXCLUDED.t_max, t_min = EXCLUDED.t_min,
         precip_mm = EXCLUDED.precip_mm, wind_max = EXCLUDED.wind_max, fetched_at = now()`,
      [day, tMax, tMin, precip, wind],
    );
    written += 1;
  }
  return written;
}

export function startObservationLoop(deps: RouteDeps): () => void {
  const tick = () =>
    fetchObservations(deps).catch((error: unknown) => deps.log.warn('observations_fetch_failed', { err: String(error) }));
  const first = setTimeout(tick, 10_000);
  const every = setInterval(tick, 3600_000);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}

export function leagueRoutes(app: FastifyInstance, deps: RouteDeps) {
  const { pool } = deps;

  app.get('/api/league', async (request) => {
    const viewer = await deps.player(request);
    const now = new Date();
    const target = localDate(now, 1);
    const since = seasonStart(now).toISOString().slice(0, 10);

    const mine = viewer
      ? await pool.query('SELECT day::text, t_max, t_min, rain, wind_max FROM forecasts WHERE player_id = $1 AND day = $2', [viewer.id, target])
      : { rows: [] };
    const history = viewer
      ? await pool.query(
          `SELECT f.day::text, f.t_max, f.t_min, f.rain, f.wind_max,
                  o.t_max AS o_t_max, o.t_min AS o_t_min, o.precip_mm, o.wind_max AS o_wind_max
           FROM forecasts f LEFT JOIN observations o ON o.day = f.day
           WHERE f.player_id = $1 ORDER BY f.day DESC LIMIT 14`,
          [viewer.id],
        )
      : { rows: [] };
    const table = await pool.query<{ player_id: string; name: string; color: string; avatar: string; points: number; days: number }>(
      `SELECT f.player_id, p.name, p.color, p.avatar,
              round(sum(${POINTS_SQL})::numeric, 1)::float AS points, count(*)::int AS days
       FROM forecasts f JOIN observations o ON o.day = f.day JOIN players p ON p.id = f.player_id
       WHERE f.day >= $1 GROUP BY f.player_id, p.name, p.color, p.avatar ORDER BY points DESC LIMIT 100`,
      [since],
    );
    const lastDay = await pool.query<{ day: string }>(`SELECT max(day)::text AS day FROM observations`);
    const yesterday = lastDay.rows[0]?.day ?? null;
    const best = yesterday
      ? await pool.query(
          `SELECT p.name, p.color, p.avatar, round((${POINTS_SQL})::numeric, 1)::float AS points
           FROM forecasts f JOIN observations o ON o.day = f.day JOIN players p ON p.id = f.player_id
           WHERE f.day = $1 ORDER BY points DESC LIMIT 3`,
          [yesterday],
        )
      : { rows: [] };
    const show = await namer(deps, request);
    const observation = yesterday ? (await pool.query('SELECT * FROM observations WHERE day = $1', [yesterday])).rows[0] : null;

    return {
      target,
      forecast: mine.rows[0] ?? null,
      history: history.rows.map((h) => ({
        day: h.day,
        forecast: { t_max: h.t_max, t_min: h.t_min, rain: h.rain, wind_max: h.wind_max },
        observed:
          h.o_t_max === null ? null : { t_max: h.o_t_max, t_min: h.o_t_min, precip_mm: h.precip_mm, wind_max: h.o_wind_max },
        points:
          h.o_t_max === null
            ? null
            : dayPoints(h, { t_max: h.o_t_max, t_min: h.o_t_min, precip_mm: h.precip_mm, wind_max: h.o_wind_max }),
      })),
      table: table.rows.map(({ player_id, ...r }) => ({ ...r, name: show(r.name), me: player_id === viewer?.id })),
      lastDay: yesterday ? { day: yesterday, observation, best: best.rows.map((r) => ({ ...r, name: show(r.name as string) })) } : null,
    };
  });

  app.put('/api/league/forecast', async (request) => {
    const viewer = await requirePlayer(deps, request);
    const b = parse(forecastBody, request.body);
    const target = localDate(new Date(), 1);
    await pool.query(
      `INSERT INTO forecasts (player_id, day, t_max, t_min, rain, wind_max) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (player_id, day) DO UPDATE SET t_max = EXCLUDED.t_max, t_min = EXCLUDED.t_min,
         rain = EXCLUDED.rain, wind_max = EXCLUDED.wind_max, updated_at = now()`,
      [viewer.id, target, b.tMax, b.tMin, b.rain, b.windMax],
    );
    return { ok: true, day: target };
  });
}
