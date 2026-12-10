import { cn } from './ui/cn';
import { Input } from './ui/field';
import { AVATARS, AVATAR_KEYS, COLORS, COLOR_KEYS, NAME_MAX, nameFor, randomLook, type AvatarKey, type ColorKey, type Look } from '@hgmk/protocol';
import { Dices } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { look } from './i18n/uk';

/** Emoji on a coloured circle: the player's face everywhere (header, lobby, tables). */
export function PlayerAvatar({ color, avatar, size = 36, className, ring }: { color: ColorKey | string; avatar: AvatarKey | string; size?: number; className?: string; ring?: boolean }) {
  const bg = COLORS[color as ColorKey] ?? COLORS.sky;
  const emoji = AVATARS[avatar as AvatarKey]?.emoji ?? '🙂';
  return (
    <span
      aria-hidden
      className={cn('inline-grid shrink-0 place-items-center rounded-full leading-none select-none', ring && 'ring-2 ring-page', className)}
      style={{ width: size, height: size, background: bg, fontSize: Math.round(size * 0.58) }}
    >
      {emoji}
    </span>
  );
}

/** Name with face: table row, lobby chip. */
export function Who({ name, color, avatar, size = 28, className }: { name: string; color: string; avatar: string; size?: number; className?: string }) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <PlayerAvatar color={color} avatar={avatar} size={size} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/**
 * Pick who to play as. Prefilled at random, so "Play" works at once. The die
 * rerolls everything; tapping the avatar swaps the animal, and a still
 * generated (not typed) name follows it.
 */
export function LookEditor({ value, onChange, compact }: { value: Look; onChange: (v: Look) => void; compact?: boolean }) {
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(!compact);
  const [spin, setSpin] = useState(0);
  const reroll = () => {
    setTyped(false);
    setSpin((s) => s + 1);
    onChange(randomLook());
  };
  const setAvatar = (avatar: AvatarKey) => onChange({ ...value, avatar, name: typed ? value.name : nameFor(avatar) });
  return (
    <div className="grid gap-5">
      <div className="grid justify-items-center gap-3">
        <motion.button
          type="button"
          key={spin}
          onClick={reroll}
          initial={{ rotate: -12, scale: 0.85 }}
          animate={{ rotate: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 14 }}
          aria-label={look.random}
          className="rounded-full shadow-float focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
        >
          <PlayerAvatar color={value.color} avatar={value.avatar} size={112} />
        </motion.button>
        <div className="flex w-full items-center gap-2">
          <Input
            aria-label={look.name}
            maxLength={NAME_MAX}
            value={value.name}
            onChange={(e) => {
              setTyped(true);
              onChange({ ...value, name: e.target.value });
            }}
            className="h-12 grow text-center text-lg font-semibold"
          />
          <button
            type="button"
            onClick={reroll}
            aria-label={look.otherName}
            className="grid size-12 shrink-0 place-items-center rounded-control border border-line bg-raised text-ink-secondary transition hover:text-ink active:scale-95"
          >
            <Dices className="size-5" />
          </button>
        </div>
      </div>

      {!open && (
        <button type="button" onClick={() => setOpen(true)} className="justify-self-center text-sm font-semibold text-accent hover:text-accent-bright">
          {look.pick}
        </button>
      )}
      {open && (
      <>
      <div className="flex flex-wrap justify-center gap-2" role="radiogroup" aria-label={look.color}>
        {COLOR_KEYS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value.color === c}
            aria-label={c}
            onClick={() => onChange({ ...value, color: c })}
            className={cn('size-8 rounded-full transition active:scale-90', value.color === c ? 'ring-2 ring-ink ring-offset-2 ring-offset-raised' : 'hover:ring-2 hover:ring-line-strong hover:ring-offset-2 hover:ring-offset-raised')}
            style={{ background: COLORS[c] }}
          />
        ))}
      </div>

      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10" role="radiogroup" aria-label={look.avatar}>
        {AVATAR_KEYS.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={value.avatar === a}
            aria-label={AVATARS[a].noun}
            onClick={() => setAvatar(a)}
            className={cn(
              'grid aspect-square place-items-center rounded-control text-2xl transition active:scale-90',
              value.avatar === a ? 'bg-accent/15 ring-2 ring-accent' : 'hover:bg-lift',
            )}
          >
            {AVATARS[a].emoji}
          </button>
        ))}
      </div>
      </>
      )}
    </div>
  );
}
