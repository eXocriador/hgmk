import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { Input } from '../ui/field';
import { CloudRain, CloudSun, Sun, Thermometer, Wind, type LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { AVATARS } from '@hgmk/protocol';
import { put, type League } from '../api';
import { formatDay } from '../lib/format';
import { Empty, ErrorNote, Loaded, PageHeader, Section, useAction } from '../ui';
import { RankTable } from './ArenaPage';
import { useApi } from '../lib/data';
import { useSite } from '../lib/site';
import { sitePages } from '../i18n/uk';
import { league as lg } from '../i18n/uk.pages';

/**
 * Forecasters' league: tomorrow's forecast for the site's city -> Open-Meteo actuals -> points.
 * Rules are on the page: without them the table is just numbers.
 */
export function LeaguePage() {
  const state = useApi<League>('/api/league');
  const city = useSite().league.city;
  return (
    <>
      <PageHeader
        eyebrow={lg.eyebrow}
        title={lg.title}
        lead={sitePages.leagueLead(city)}
      />
      <Loaded state={state}>
        {(league) => (
          <>
            <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
              <ForecastForm league={league} onSaved={state.reload} />
              <div className="grid content-start gap-6">
                {league.lastDay && (
                  <section className="isobars grid gap-4 rounded-surface p-5 sm:p-6">
                    <h2 className="text-xs font-bold tracking-[0.14em] text-deep-ink-secondary uppercase">{lg.fact} · {formatDay(league.lastDay.day)}</h2>
                    <Observed o={league.lastDay.observation} />
                    {league.lastDay.best.length > 0 && (
                      <p className="border-t border-deep-line pt-3 text-sm text-deep-ink-secondary">
                        {lg.best}{' '}
                        {league.lastDay.best.map((b, i) => (
                          <span key={b.name} className="whitespace-nowrap">
                            {i > 0 && ' · '}
                            {AVATARS[b.avatar]?.emoji} <strong className="font-semibold text-deep-ink">{b.name}</strong> {b.points}
                          </span>
                        ))}
                      </p>
                    )}
                  </section>
                )}
                <section className="grid content-start gap-3 rounded-surface border border-line p-5 text-sm">
                  <h2 className="font-bold">{lg.rulesTitle}</h2>
                  <ul className="grid gap-2.5 text-ink-secondary">
                    <Rule icon={Thermometer} points="10 + 10">
                      {lg.ruleTemp}
                    </Rule>
                    <Rule icon={CloudRain} points="5">
                      {lg.ruleRain}
                    </Rule>
                    <Rule icon={Wind} points="5">
                      {lg.ruleWind}
                    </Rule>
                  </ul>
                  <a className="text-xs text-ink-tertiary underline-offset-2 hover:underline" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                    Weather data by Open-Meteo.com
                  </a>
                </section>
              </div>
            </div>

            <Section title={lg.table} className="max-w-3xl">
              {league.table.length === 0 ? (
                <Empty icon={CloudSun}>{lg.tableEmpty}</Empty>
              ) : (
                <RankTable rows={league.table.map((r) => ({ name: r.name, face: r, value: r.points, extra: lg.days(r.days), me: r.me }))} />
              )}
            </Section>

            {league.history.length > 0 && (
              <Section title={lg.mine}>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[34rem] text-sm">
                    <thead className="text-left text-xs tracking-wide text-ink-tertiary uppercase">
                      <tr>
                        <th className="py-2 pr-3 font-normal">{lg.colDay}</th>
                        <th className="pr-3 font-normal">{lg.colMax}</th>
                        <th className="pr-3 font-normal">{lg.colMin}</th>
                        <th className="pr-3 font-normal">{lg.colRain}</th>
                        <th className="pr-3 font-normal">{lg.colWind}</th>
                        <th className="text-right font-normal">{lg.colPoints}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {league.history.map((h) => (
                        <tr key={h.day} className="border-t border-line">
                          <td className="py-3 pr-3 font-semibold">{formatDay(h.day)}</td>
                          <Cell f={`${h.forecast.t_max}°`} o={h.observed && `${round(h.observed.t_max)}°`} />
                          <Cell f={`${h.forecast.t_min}°`} o={h.observed && `${round(h.observed.t_min)}°`} />
                          <Cell f={h.forecast.rain ? lg.yes : lg.no} o={h.observed && (h.observed.precip_mm >= 0.5 ? lg.yesMm(round(h.observed.precip_mm)) : lg.no)} />
                          <Cell f={lg.mps(h.forecast.wind_max)} o={h.observed && lg.mps(round(h.observed.wind_max))} />
                          <td className="text-right font-display font-medium tabular-nums">{h.points ? h.points.total : <span className="font-normal text-ink-tertiary">{lg.waiting}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Section>
            )}
          </>
        )}
      </Loaded>
    </>
  );
}

const round = (x: number) => Math.round(x * 10) / 10;

function Cell({ f, o }: { f: string; o: string | null }) {
  return (
    <td className="pr-3">
      {f}
      {o && <span className="block text-xs text-ink-tertiary">{lg.observed} {o}</span>}
    </td>
  );
}

function Observed({ o }: { o: { t_max: number; t_min: number; precip_mm: number; wind_max: number } }) {
  return (
    <dl className="grid grid-cols-3 gap-3">
      <Stat icon={Sun} label={lg.temp} value={`${Math.round(o.t_max)}°`} sub={lg.min(Math.round(o.t_min))} />
      <Stat icon={CloudRain} label={lg.rain} value={String(round(o.precip_mm))} sub={lg.mm} />
      <Stat icon={Wind} label={lg.wind} value={String(round(o.wind_max))} sub={lg.ms} />
    </dl>
  );
}

function Stat({ icon: Icon, label, value, sub }: { icon: LucideIcon; label: string; value: string; sub: string }) {
  return (
    <div className="grid gap-1">
      <dt className="flex items-center gap-1.5 text-xs text-deep-ink-secondary">
        <Icon className="size-3.5 text-signal" /> {label}
      </dt>
      <dd className="font-display text-3xl font-medium tracking-tight">{value}</dd>
      <dd className="text-xs text-deep-ink-secondary">{sub}</dd>
    </div>
  );
}

function Rule({ icon: Icon, points, children }: { icon: LucideIcon; points: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <Icon className="mt-0.5 size-4 shrink-0 text-accent" />
      <span className="grow">{children}</span>
      <span className="shrink-0 font-display text-xs font-medium text-ink">{points}</span>
    </li>
  );
}

function ForecastForm({ league, onSaved }: { league: League; onSaved: () => void }) {
  const f = league.forecast;
  const [tMax, setTMax] = useState(f ? String(f.t_max) : '');
  const [tMin, setTMin] = useState(f ? String(f.t_min) : '');
  const [rain, setRain] = useState<boolean | null>(f ? f.rain : null);
  const [wind, setWind] = useState(f ? String(f.wind_max) : '');
  const [saved, setSaved] = useState(false);
  const { busy, error, act } = useAction();
  useEffect(() => setSaved(false), [tMax, tMin, rain, wind]);
  const num = (s: string) => Number(s.replace(',', '.'));
  const valid = [tMax, tMin, wind].every((s) => s.trim() !== '' && Number.isFinite(num(s))) && rain !== null;

  return (
    <Card className="grid content-start gap-5">
      <div className="grid gap-1">
        <p className="text-xs font-bold tracking-[0.14em] text-accent uppercase">{lg.yourForecast}</p>
        <h2 className="font-display text-2xl font-medium tracking-tight">{lg.forDay(formatDay(league.target))}</h2>
        <p className={cn('text-sm', f ? 'font-semibold text-ok' : 'text-ink-tertiary')}>
          {f ? lg.accepted : lg.open}
        </p>
      </div>
      <form
        className="grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          const ok = await act(() => put('/api/league/forecast', { tMax: num(tMax), tMin: num(tMin), rain, windMax: num(wind) }));
          if (ok) {
            setSaved(true);
            onSaved();
          }
        }}
      >
        <div className="grid grid-cols-3 gap-3">
          <NumberField label={lg.maxField} value={tMax} onChange={setTMax} />
          <NumberField label={lg.minField} value={tMin} onChange={setTMin} />
          <NumberField label={lg.windField} value={wind} onChange={setWind} />
        </div>
        <div className="grid gap-1.5">
          <span className="text-sm text-ink-secondary">{lg.rainField}</span>
          <div className="grid grid-cols-2 gap-2">
            {[
              [true, lg.rainYes],
              [false, lg.rainNo],
            ].map(([v, label]) => (
              <button
                type="button"
                key={String(v)}
                onClick={() => setRain(v as boolean)}
                className={cn(
                  'h-11 rounded-control border text-sm font-semibold transition-colors',
                  rain === v ? 'border-accent bg-accent text-on-accent' : 'border-line bg-sunken text-ink-secondary hover:text-ink',
                )}
              >
                {label as string}
              </button>
            ))}
          </div>
        </div>
        <ErrorNote error={error} />
        <Button type="submit" variant="primary" className="h-12 text-base" disabled={!valid || busy}>
          {saved ? lg.saved : f ? lg.update : lg.send}
        </Button>
      </form>
    </Card>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="grid gap-1.5 text-sm text-ink-secondary">
      {label}
      <Input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="—" className="h-14 text-center font-display text-2xl font-medium tabular-nums" />
    </label>
  );
}
