import { cn } from '../ui/cn';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'wouter';
import { type PastEventResult } from '../api';
import { formatDate, formatPoints, plural } from '../lib/format';
import { Loaded, Loading, PageHeader, Section } from '../ui';
import { useApi } from '../lib/data';
import { RankTable } from './ArenaPage';
import { events as t, forms } from '../i18n/uk';

/** A held event: when, how many people, and the table of participants. */
export function EventPage({ id }: { id: string }) {
  const state = useApi<PastEventResult>(`/api/arena/events/${id}`);
  return (
    <Loaded state={state} skeleton={<Loading rows={6} className="h-12" />}>
      {({ event, people }) => (
        <>
          <div className="grid gap-4">
            <Link
              href="/arena?tab=events"
              className="group inline-flex items-center gap-1.5 justify-self-start text-sm font-semibold text-accent transition-colors duration-150 hover:text-accent-bright"
            >
              <ArrowLeft className="size-4 transition-transform duration-150 group-hover:-translate-x-0.5" /> {t.back}
            </Link>
            <PageHeader title={event.title} lead={event.description || undefined} />
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-5 border-y border-line py-5 sm:flex sm:flex-wrap sm:gap-x-12">
            <Fact label={t.date} value={formatDate(event.held_at, true)} className="col-span-2 sm:col-span-1" />
            <Fact label={plural(event.participants, ...forms.participants)} value={event.participants} />
            <Fact label={t.finished} value={event.finished} />
            <Fact label={plural(event.answers, ...forms.answers)} value={event.answers} />
            <Fact label={plural(event.questions, ...forms.questions)} value={event.questions} />
          </dl>
          <Section title={t.table} className="max-w-3xl">
            <RankTable
              rows={people.map((p) => ({
                name: p.name,
                face: p,
                value: p.points,
                extra: p.finished ? t.correct(p.correct, event.scored) : t.stopped(p.current, event.questions),
                me: p.me,
              }))}
            />
          </Section>
        </>
      )}
    </Loaded>
  );
}

function Fact({ label, value, className }: { label: string; value: string | number; className?: string }) {
  return (
    <div className={cn('flex flex-col-reverse gap-1', className)}>
      <dt className="text-sm text-ink-tertiary">{label}</dt>
      <dd className="font-display text-2xl font-medium tabular-nums">{typeof value === 'number' ? formatPoints(value) : value}</dd>
    </div>
  );
}
