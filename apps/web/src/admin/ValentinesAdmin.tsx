import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import { ConfirmDialog } from '../ui/dialog';
import { Field, Input } from '../ui/field';
import { Tag } from '../ui/tag';
import { Tooltip } from '../ui/tooltip';
import { Check, EyeOff, Heart, Music, Presentation, RotateCcw, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { del, put, type AdminValentine, type ValentineBox, type ValentineStatus } from '../api';
import { PlayerAvatar } from '../identity';
import { valentines as v } from '../i18n/uk.valentines';
import { useApi } from '../lib/data';
import { formatDateTime, fromLocalInput, toLocalInput } from '../lib/format';
import { PRESS } from '../pages/ValentinesPage';
import { Empty, ErrorNote, Loaded, Segmented, TabPanel, useAction } from '../ui';

const t = v.admin;
const EASE = [0.22, 1, 0.36, 1] as const;

interface Queue {
  box: ValentineBox & { count: number };
  counts: Partial<Record<ValentineStatus, number>>;
  valentines: AdminValentine[];
}

/** Moderation: nothing reaches the projector before "approve". The admin sees every author, anonymous ones too. */
export function ValentinesAdmin() {
  const state = useApi<Queue>('/api/admin/valentines');
  const [filter, setFilter] = useState<ValentineStatus>('pending');
  return (
    <Loaded state={state}>
      {(q) => {
        const list = q.valentines.filter((x) => x.status === filter);
        if (filter !== 'pending') list.reverse();
        return (
          <>
            <BoxDates box={q.box} onSaved={state.reload} />
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                value={filter}
                onChange={setFilter}
                options={(['pending', 'approved', 'hidden'] as const).map((s) => [s, <>{t.filters[s]} <span className="tabular-nums text-ink-tertiary">{q.counts[s] ?? 0}</span></>] as const)}
              />
              <span className="grow" />
              <Button asChild variant="secondary" className={PRESS}>
                <Link href="/host/valentines">
                  <Presentation className="size-4" /> {t.projector}
                </Link>
              </Button>
            </div>
            <TabPanel id={filter}>
              {list.length === 0 ? (
                <Empty icon={Heart}>{t.empty[filter]}</Empty>
              ) : (
                <ul className="grid gap-3 lg:grid-cols-2">
                  <AnimatePresence initial={false} mode="popLayout">
                    {list.map((x) => (
                      <Item key={x.id} item={x} onChange={state.reload} />
                    ))}
                  </AnimatePresence>
                </ul>
              )}
            </TabPanel>
          </>
        );
      }}
    </Loaded>
  );
}

function BoxDates({ box, onSaved }: { box: Queue['box']; onSaved: () => Promise<void> }) {
  const [opensAt, setOpensAt] = useState(box.opensAt ? toLocalInput(box.opensAt) : '');
  const [closesAt, setClosesAt] = useState(box.closesAt ? toLocalInput(box.closesAt) : '');
  const [saved, setSaved] = useState(false);
  const { busy, error, act } = useAction();
  useEffect(() => {
    if (!saved) return;
    const id = setTimeout(() => setSaved(false), 2000);
    return () => clearTimeout(id);
  }, [saved]);
  const save = () =>
    act(() => put('/api/admin/valentines/box', { opensAt: opensAt ? fromLocalInput(opensAt) : null, closesAt: closesAt ? fromLocalInput(closesAt) : null })).then(
      (ok) => ok && (setSaved(true), void onSaved()),
    );
  return (
    <section className="grid gap-4 rounded-surface border border-line bg-raised p-5 shadow-raised">
      <div className="flex items-center gap-3">
        <h2 className="grow font-display text-lg font-medium tracking-tight">{t.box}</h2>
        <span className={cn('inline-flex items-center gap-1.5 text-sm font-semibold', box.open ? 'text-rose' : 'text-ink-tertiary')}>
          <span className={cn('size-2 rounded-full', box.open ? 'bg-rose' : 'bg-ink-muted')} />
          {box.open ? t.open : t.closed}
        </span>
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Field label={t.opensAt}>{(c) => <Input {...c} type="datetime-local" value={opensAt} onChange={(e) => setOpensAt(e.target.value)} />}</Field>
        <Field label={t.closesAt}>{(c) => <Input {...c} type="datetime-local" value={closesAt} onChange={(e) => setClosesAt(e.target.value)} />}</Field>
        <Button variant="primary" disabled={busy} className={cn('min-w-36', PRESS)} onClick={() => void save()}>
          {saved ? (
            <>
              <Check className="size-4" /> {t.saved}
            </>
          ) : (
            t.save
          )}
        </Button>
      </div>
      <ErrorNote error={error} />
    </section>
  );
}

function Item({ item, onChange }: { item: AdminValentine; onChange: () => Promise<void> }) {
  const { act, error, busy } = useAction();
  const [asking, setAsking] = useState(false);
  const status = (s: ValentineStatus) => void act(() => put(`/api/admin/valentines/${item.id}/status`, { status: s })).then((ok) => { if (ok) return onChange(); });
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE } }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.16, ease: 'easeIn' } }}
      className="grid content-start gap-3 rounded-surface border border-line bg-raised p-4"
    >
      <div className="flex items-center gap-2.5">
        <PlayerAvatar color={item.author.color} avatar={item.author.avatar} size={30} />
        <Tooltip text={item.author.name}>
          <span className="min-w-0 truncate font-semibold">
            {item.author.name}
          </span>
        </Tooltip>
        {item.anonymous && <Tag>{t.anonymous}</Tag>}
        <span className="grow" />
        <time className="shrink-0 text-xs text-ink-tertiary tabular-nums">{formatDateTime(item.createdAt)}</time>
      </div>
      <p className="text-sm font-semibold text-rose">{item.to ? v.forName(item.to) : v.toAll}</p>
      {item.body && <p className="valentine-text text-pretty">{item.body}</p>}
      {item.media?.kind === 'image' && <img src={item.media.url} alt="" loading="lazy" className="max-h-72 w-full rounded-control bg-sunken object-contain outline -outline-offset-1 outline-black/10" />}
      {item.media?.kind === 'video' && <video src={item.media.url} controls preload="metadata" playsInline className="max-h-72 w-full rounded-control bg-black" />}
      {item.media?.kind === 'audio' && <audio src={item.media.url} controls preload="metadata" className="w-full" />}
      {item.link && (
        <a href={item.link} target="_blank" rel="noreferrer noopener" className="inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-accent hover:text-accent-bright">
          <Music className="size-4 shrink-0" /> <span className="truncate">{item.link}</span>
        </a>
      )}
      <ErrorNote error={error} />
      <div className="flex flex-wrap gap-2 border-t border-line pt-3">
        {item.status !== 'approved' && (
          <Button size="sm" disabled={busy} className={cn('bg-rose text-on-rose not-disabled:hover:bg-rose-bright', PRESS)} onClick={() => status('approved')}>
            <Check className="size-4" /> {t.approve}
          </Button>
        )}
        {item.status !== 'hidden' && (
          <Button size="sm" variant="secondary" disabled={busy} className={PRESS} onClick={() => status('hidden')}>
            <EyeOff className="size-4" /> {t.hide}
          </Button>
        )}
        {item.status !== 'pending' && (
          <Button size="sm" variant="ghost" disabled={busy} className={PRESS} onClick={() => status('pending')}>
            <RotateCcw className="size-4" /> {t.back}
          </Button>
        )}
        <span className="grow" />
        <Button size="sm" variant="ghost" disabled={busy} className={cn('text-critical', PRESS)} onClick={() => setAsking(true)}>
          <Trash2 className="size-4" /> {t.delete}
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        title={`${t.delete}?`}
        text={t.deleteText}
        confirmLabel={t.delete}
        cancelLabel={v.cancel}
        danger
        onConfirm={() => {
          setAsking(false);
          void act(() => del(`/api/admin/valentines/${item.id}`)).then((ok) => { if (ok) return onChange(); });
        }}
        onCancel={() => setAsking(false)}
      />
    </motion.li>
  );
}
