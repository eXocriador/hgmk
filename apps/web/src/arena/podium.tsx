import { cn } from '../ui/cn';
import type { Standing, TeamStanding } from '@hgmk/protocol';
import { motion } from 'motion/react';
import { formatPoints } from '../lib/format';
import { PlayerAvatar } from '../identity';
import { parts as words } from '../i18n/uk.arena';

/** Podium: second left, first centre and highest, third right. */
export function Podium({ standings, large = false }: { standings: Standing[]; large?: boolean }) {
  const order = [standings[1], standings[0], standings[2]];
  const heights = large ? ['h-40', 'h-56', 'h-28'] : ['h-24', 'h-32', 'h-16'];
  const places = [2, 1, 3];
  return (
    <div className="grid grid-cols-3 items-end gap-3">
      {order.map((s, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: [0.6, 1.2, 0.2][i] ?? 0, type: 'spring', bounce: 0.35 }}
          className="grid justify-items-center gap-2 text-center"
        >
          {s ? (
            <>
              <PlayerAvatar color={s.color} avatar={s.avatar} size={large ? 88 : 48} />
              <span className={cn('max-w-full truncate font-semibold', large ? 'text-2xl' : 'text-base')}>{s.name}</span>
              <span className={cn('text-ink-secondary tabular-nums', large ? 'text-lg' : 'text-sm')}>{formatPoints(s.points)}</span>
            </>
          ) : (
            <span className="text-ink-muted">—</span>
          )}
          <div
            className={cn(
              'grid w-full place-items-center rounded-t-surface font-bold text-white',
              heights[i],
              ['bg-answer-4', 'bg-answer-2', 'bg-answer-1'][i],
              large ? 'text-6xl' : 'text-3xl',
            )}
          >
            {places[i]}
          </div>
        </motion.div>
      ))}
    </div>
  );
}

/** Table with reorder animation (`layout`). */
export function Leaderboard({ standings, limit = 10, large = false }: { standings: Standing[]; limit?: number; large?: boolean }) {
  return (
    <ol className="grid gap-2">
      {standings.slice(0, limit).map((s, i) => (
        <motion.li
          layout
          key={s.key}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className={cn('flex items-center gap-3 rounded-control bg-raised px-4 shadow-raised', large ? 'py-3 text-xl' : 'py-2')}
        >
          <span className="w-8 font-bold text-ink-tertiary tabular-nums">{i + 1}</span>
          <PlayerAvatar color={s.color} avatar={s.avatar} size={large ? 44 : 30} />
          <span className="grow truncate font-semibold">
            {s.name}
            {s.team && <span className="ml-2 text-sm font-normal text-ink-tertiary">{s.team}</span>}
          </span>
          {s.delta > 0 && <span className="text-sm font-semibold text-ok">▲{s.delta}</span>}
          <span className="font-bold tabular-nums">{formatPoints(s.points)}</span>
        </motion.li>
      ))}
    </ol>
  );
}

export function TeamBoard({ teams, large = false }: { teams: TeamStanding[]; large?: boolean }) {
  const max = Math.max(1, ...teams.map((t) => t.points));
  return (
    <ol className="grid gap-2">
      {teams.map((t, i) => (
        <li key={t.team} className={cn('grid gap-1', large && 'text-lg')}>
          <div className="flex items-baseline gap-2">
            <span className="font-bold tabular-nums">{i + 1}.</span>
            <span className="grow font-semibold">{t.team}</span>
            <span className="text-sm text-ink-tertiary">{words.members(t.members)}</span>
            <span className="font-bold tabular-nums">{formatPoints(t.points)}</span>
          </div>
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${(t.points / max) * 100}%` }}
            transition={{ duration: 0.8, delay: i * 0.1 }}
            className={cn('h-3 rounded-full', ['bg-answer-1', 'bg-answer-2', 'bg-answer-3', 'bg-answer-4', 'bg-answer-5', 'bg-answer-6'][i % 6])}
          />
        </li>
      ))}
    </ol>
  );
}
