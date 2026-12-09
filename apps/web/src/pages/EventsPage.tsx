import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import { ArrowRight, CalendarDays, CalendarPlus, Clock, Landmark, MapPin } from 'lucide-react';
import { Link } from 'wouter';
import { type EventItem } from '../api';
import { calendar as t } from '../i18n/uk';
import { formatDayNumber, formatMonthShort, formatTime, formatWeekday } from '../lib/format';
import { Markdown, plainText } from '../lib/markdown';
import { Empty, Loaded, Loading, PageHeader, Section } from '../ui';
import { useApi } from '../lib/data';

const KYIV = 'Europe/Kyiv';
const dayFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: KYIV, day: 'numeric', month: 'long' });
const monthYearFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: KYIV, month: 'long', year: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: KYIV, month: 'long' });
const yearFmt = new Intl.DateTimeFormat('uk-UA', { timeZone: KYIV, year: 'numeric' });
/** "<month> 2026 <suffix>" → "<Month> 2026". */
const monthTitle = (iso: string) => monthYearFmt.format(new Date(iso)).replace(/[^\d]+$/, '').replace(/^./, (c) => c.toUpperCase());

export function EventsPage() {
  const soon = useApi<{ events: EventItem[] }>('/api/events');
  const past = useApi<{ events: EventItem[] }>('/api/events?past=1');
  return (
    <>
      <PageHeader
        eyebrow={t.eyebrow}
        title={t.title}
        lead={t.pageLead}
        actions={
          <Button asChild>
            <a href="/api/events.ics" download>
              <CalendarPlus className="size-4" /> {t.subscribe}
            </a>
          </Button>
        }
      />
      <Section title={t.soon}>
        <Loaded state={soon} skeleton={<Loading rows={2} className="h-24" />}>
          {({ events }) =>
            events.length === 0 ? (
              <Empty icon={CalendarDays}>{t.emptySoon}</Empty>
            ) : (
              <ul className="stagger grid divide-y divide-line">
                {events.map((e) => (
                  <li key={e.id}>
                    <EventRow event={e} full />
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </Section>
      <Loaded state={past} skeleton={<Loading rows={4} className="h-24" />}>
        {({ events }) => events.length > 0 && <Timeline events={events} />}
      </Loaded>
    </>
  );
}

/** Past events, newest first, grouped by month along one line. */
function Timeline({ events }: { events: EventItem[] }) {
  const months: { title: string; items: EventItem[] }[] = [];
  for (const e of events) {
    const title = monthTitle(e.starts_at);
    const last = months.at(-1);
    if (last?.title === title) last.items.push(e);
    else months.push({ title, items: [e] });
  }
  return (
    <Section title={t.past}>
      <div className="grid gap-8">
        {months.map((m) => (
          <section key={m.title} className="grid gap-1">
            <h3 className="text-sm font-semibold text-ink-tertiary">{m.title}</h3>
            <ol className="stagger relative grid border-l border-line pl-5 sm:pl-7">
              {m.items.map((e) => (
                <li key={e.id} className="relative">
                  <span className="absolute top-9 -left-[calc(1.25rem+4.5px)] size-2 rounded-full bg-accent ring-4 ring-page sm:-left-[calc(1.75rem+4.5px)]" aria-hidden />
                  <EventRow event={e} full />
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </Section>
  );
}

/** The date tile: a day, a deadline ("until"), or a whole month. */
export function EventDate({ event: e, className }: { event: EventItem; className?: string }) {
  const iso = e.dates === 'deadline' ? (e.ends_at ?? e.starts_at) : e.starts_at;
  const [top, main, bottom] =
    e.dates === 'month'
      ? [monthFmt.format(new Date(iso)), yearFmt.format(new Date(iso)).replace(/[^\d]+$/, ''), '']
      : e.dates === 'deadline'
        ? [formatMonthShort(iso), formatDayNumber(iso), t.deadline]
        : [formatMonthShort(iso), formatDayNumber(iso), formatWeekday(iso)];
  return (
    <div
      className={cn(
        'grid w-14 shrink-0 self-start justify-items-center rounded-control border bg-raised py-1.5 leading-none sm:w-16',
        e.dates === 'deadline' ? 'border-signal-ink/40' : 'border-line',
        className,
      )}
    >
      <span className={cn('font-bold text-accent uppercase', e.dates === 'month' ? 'text-[0.55rem] tracking-normal' : 'text-[0.65rem] tracking-wider')}>{top}</span>
      <span className={cn('mt-1 font-display font-medium', e.dates === 'month' ? 'text-lg' : 'text-xl')}>{main}</span>
      {bottom && <span className={cn('mt-1 text-[0.65rem]', e.dates === 'deadline' ? 'font-semibold text-signal-ink' : 'text-ink-tertiary')}>{bottom}</span>}
    </div>
  );
}

/** One event: date tile, title, when / who / where, the description, and the quiz results if one was held. */
export function EventRow({ event: e, full = false }: { event: EventItem; full?: boolean }) {
  const multiDay = e.dates === 'day' && e.ends_at && dayFmt.format(new Date(e.ends_at)) !== dayFmt.format(new Date(e.starts_at));
  const when =
    e.dates === 'deadline'
      ? t.until(dayFmt.format(new Date(e.ends_at ?? e.starts_at)))
      : multiDay
        ? `${dayFmt.format(new Date(e.starts_at))} – ${dayFmt.format(new Date(e.ends_at!))}`
      : !e.dates || e.dates === 'time'
        ? `${formatTime(e.starts_at)}${e.ends_at ? `–${formatTime(e.ends_at)}` : ''}`
        : null;
  return (
    <div className="flex gap-4 py-4 sm:gap-5">
      <EventDate event={e} />
      <div className="grid min-w-0 grow content-start gap-1.5">
        <h3 className="text-[1.05rem] leading-snug font-bold text-pretty">{e.title}</h3>
        {(when || e.organizer || e.place) && (
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
            {when && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="size-3.5 text-ink-tertiary" /> {when}
              </span>
            )}
            {e.organizer && (
              <span className="inline-flex items-center gap-1.5">
                <Landmark className="size-3.5 text-ink-tertiary" /> {e.organizer}
              </span>
            )}
            {e.place && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5 text-ink-tertiary" /> {e.place}
              </span>
            )}
          </p>
        )}
        {e.description &&
          (full ? (
            <Markdown text={e.description} className="text-sm text-ink-secondary" />
          ) : (
            <p className="line-clamp-2 text-sm text-pretty text-ink-secondary">{plainText(e.description)}</p>
          ))}
        {e.quiz_id && (
          <Link
            href={`/arena/events/${e.quiz_id}`}
            className="group inline-flex items-center gap-1.5 justify-self-start text-sm font-bold text-accent transition-colors duration-150 hover:text-accent-bright"
          >
            {t.results} <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
