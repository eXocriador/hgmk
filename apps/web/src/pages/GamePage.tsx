import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { Tag } from '../ui/tag';
import { QUESTION_TYPE_LABEL, UNSCORED, type AnswerPayload, type Question } from '@hgmk/protocol';
import { Link } from 'wouter';
import type { GameDetail } from '../api';
import { CorrectAnswer, RevealView } from '../arena/parts';
import { formatDateTime, formatPoints } from '../lib/format';
import { Loaded, PageHeader, Section } from '../ui';
import { RankTable } from './ArenaPage';
import { useApi } from '../lib/data';
import { game as gm } from '../i18n/uk.pages';

/** Review of a played game: table, and per question what the room answered and why. */
export function GamePage({ id }: { id: string }) {
  const state = useApi<GameDetail>(`/api/arena/games/${id}`);
  return (
    <Loaded state={state}>
      {({ game, players, myAnswers }) => {
        const mine = new Map(myAnswers.map((a) => [a.q_index, a]));
        const teams =
          game.mode === 'teams'
            ? game.teams
                .map((t) => {
                  const m = players.filter((p) => p.team === t);
                  return { name: t, value: m.length ? Math.round(m.reduce((s, p) => s + p.points, 0) / m.length) : 0, members: m.length };
                })
                .filter((t) => t.members > 0)
                .sort((a, b) => b.value - a.value)
            : [];
        return (
          <>
            <PageHeader
              title={game.title}
              lead={gm.lead(formatDateTime(game.finished_at), players.length, game.questions.length)}
              actions={
                game.practiceQuizId && (
                  <Button asChild variant="primary">
                    <Link href={`/arena/practice/${game.practiceQuizId}`}>{gm.solo}</Link>
                  </Button>
                )
              }
            />
            <div className={cn('grid gap-8', teams.length > 0 && 'lg:grid-cols-[3fr_2fr]')}>
              <Section title={gm.table}>
                <RankTable rows={players.map((p) => ({ name: p.name, face: p, sub: p.team, value: p.points, extra: '', me: p.mine }))} />
              </Section>
              {teams.length > 0 && (
                <Section title={gm.teams}>
                  <RankTable rows={teams.map((t) => ({ name: t.name, sub: null, value: t.value, extra: gm.members(t.members), me: false }))} />
                </Section>
              )}
            </div>
            <Section title={gm.questions}>
              <div className="grid gap-4">
                {game.questions.map((q, i) => (
                  <QuestionReview key={i} index={i} q={q} reveal={game.reveals[i] ?? null} my={mine.get(i) ?? null} />
                ))}
              </div>
            </Section>
          </>
        );
      }}
    </Loaded>
  );
}

function QuestionReview({
  index,
  q,
  reveal,
  my,
}: {
  index: number;
  q: Question;
  reveal: GameDetail['game']['reveals'][number];
  my: { answer: unknown; accuracy: number | null; points: number } | null;
}) {
  return (
    <Card padding="md" className="grid gap-3">
      <div className="flex flex-wrap items-start gap-2">
        <span className="font-bold text-ink-tertiary tabular-nums">{index + 1}.</span>
        <h3 className="grow font-semibold">{q.text}</h3>
        <Tag>{QUESTION_TYPE_LABEL[q.type]}</Tag>
      </div>
      {q.image && <img src={q.image} alt="" className="max-h-60 justify-self-start rounded-control" />}
      {reveal ? <RevealView stats={reveal} question={q} /> : <p className="text-sm text-ink-tertiary">{gm.notPlayed}</p>}
      {!UNSCORED.has(q.type) && (
        <p className="text-sm">
          <span className="text-ink-tertiary">{gm.correct}</span>
          <strong>
            <CorrectAnswer q={q} />
          </strong>
        </p>
      )}
      {q.explanation && <p className="rounded-control bg-sunken px-3 py-2 text-sm text-ink-secondary">{q.explanation}</p>}
      {my && (
        <p className="text-sm">
          <span className="text-ink-tertiary">{gm.yours}</span>
          {describeAnswer(q, my.answer as AnswerPayload)}
          {!UNSCORED.has(q.type) && <strong className="ml-2">+{formatPoints(my.points)}</strong>}
        </p>
      )}
    </Card>
  );
}

export function describeAnswer(q: Question, a: AnswerPayload): string {
  if ('choice' in a && 'options' in q) return a.choice.map((c) => q.options[c]).join(', ');
  if ('value' in a) return `${a.value.toLocaleString('uk-UA')}${q.type === 'number' && q.unit ? ` ${q.unit}` : ''}`;
  if ('point' in a) return `${a.point.lat.toFixed(3)}, ${a.point.lng.toFixed(3)}`;
  if ('order' in a && q.type === 'order') return a.order.map((i) => q.items[i]).join(' → ');
  if ('text' in a) return a.text;
  return '—';
}
