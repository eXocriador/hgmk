import { Button } from '../ui/button';
import { cn } from '../ui/cn';
import { ConfirmDialog } from '../ui/dialog';
import { Field, Input } from '../ui/field';
import { Tooltip } from '../ui/tooltip';
import { PLAYER_HEADER } from '@hgmk/protocol';
import { Film, Heart, ImageIcon, Link2, Music, Paperclip, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { ApiError, del, type MediaKind, type MyValentine, type ValentineBox } from '../api';
import { valentines as t } from '../i18n/uk.valentines';
import { useApi } from '../lib/data';
import { formatDateTime, formatSize } from '../lib/format';
import { playerToken } from '../lib/player';
import { ErrorNote, Loaded, PageHeader, Segmented, textareaClass, useSession } from '../ui';

export const PRESS = 'transition-[color,background-color,border-color,transform] duration-150 active:scale-[0.97] active:duration-75';
export const MEDIA_ICON: Record<MediaKind, typeof Film> = { image: ImageIcon, video: Film, audio: Music };
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,audio/*';
const BODY_MAX = 1000;
const EASE = [0.22, 1, 0.36, 1] as const;

const when = (iso: string) => formatDateTime(iso);

export function boxLead(box: ValentineBox): string {
  if (box.open && box.closesAt) return t.leadOpen(when(box.closesAt));
  if (box.opensAt && new Date(box.opensAt) > new Date()) return t.leadSoon(when(box.opensAt));
  if (box.closesAt && new Date(box.closesAt) <= new Date()) return t.leadClosed;
  return t.leadUnset;
}

export function ValentinesPage() {
  const state = useApi<{ box: ValentineBox; mine: MyValentine[] }>('/api/valentines');
  const { me } = useSession();
  return (
    <Loaded state={state} skeleton={<Skeleton />}>
      {({ box, mine }) => (
        <>
          <PageHeader title={t.title} lead={boxLead(box)} />
          <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            {box.open &&
              (me.player ? (
                <DropForm name={me.player.name} onSent={state.reload} />
              ) : (
                <div className="grid justify-items-start gap-4 rounded-surface border border-rose-line bg-rose-soft p-6">
                  <Heart className="size-6 text-rose" strokeWidth={1.75} />
                  <p className="max-w-md text-pretty text-ink-secondary">{t.needProfile}</p>
                  <Button asChild className={cn('bg-rose text-on-rose not-disabled:hover:bg-rose-bright', PRESS)}>
                    <Link href="/profile">{t.makeProfile}</Link>
                  </Button>
                </div>
              ))}
            {mine.length > 0 && <Mine items={mine} open={box.open} onChange={state.reload} />}
          </div>
        </>
      )}
    </Loaded>
  );
}

function Skeleton() {
  return (
    <>
      <div className="grid gap-3">
        <div className="skeleton h-10 w-72 rounded-control" />
        <div className="skeleton h-6 w-full max-w-xl rounded-control" />
      </div>
      <div className="grid gap-10 lg:grid-cols-[1.25fr_1fr]">
        <div className="skeleton h-[30rem] rounded-surface" />
        <div className="skeleton h-48 rounded-surface" />
      </div>
    </>
  );
}

/** POST with upload progress: fetch has none, and a 50 MB video on mobile data needs one. */
function send(form: FormData, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/valentines');
    const token = playerToken();
    if (token) xhr.setRequestHeader(PLAYER_HEADER, token);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve();
      let message: string = t.serverError;
      try {
        message = (JSON.parse(xhr.responseText) as { detail?: { message?: string } }).detail?.message ?? message;
      } catch {
        /* not JSON */
      }
      reject(new ApiError(xhr.status, 'http-error', message));
    };
    xhr.onerror = () => reject(new ApiError(0, 'network', t.network));
    xhr.send(form);
  });
}

function kindOf(file: File): MediaKind {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'image';
}

function DropForm({ name, onSent }: { name: string; onSent: () => Promise<void> }) {
  const [to, setTo] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preview = useObjectUrl(file);
  const canSend = progress === null && (body.trim() !== '' || link.trim() !== '' || file !== null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSend) return;
    const form = new FormData();
    form.append('to', to);
    form.append('body', body);
    form.append('anonymous', anonymous ? '1' : '0');
    form.append('link', link);
    if (file) form.append('media', file);
    setError(null);
    setProgress(0);
    try {
      await send(form, setProgress);
      setTo('');
      setBody('');
      setLink('');
      setFile(null);
      setSent(true);
      await onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="relative">
      <AnimatePresence mode="popLayout" initial={false}>
        {sent ? (
          <motion.div
            key="sent"
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.32, ease: EASE } }}
            exit={{ opacity: 0, transition: { duration: 0.16 } }}
            className="grid justify-items-center gap-4 rounded-surface border border-rose-line bg-rose-soft px-6 py-12 text-center"
          >
            <motion.span
              initial={{ y: -18, opacity: 0 }}
              animate={{ y: 0, opacity: 1, transition: { delay: 0.08, duration: 0.32, ease: EASE } }}
              className="grid size-14 place-items-center rounded-full bg-rose text-on-rose"
            >
              <Heart className="size-6" fill="currentColor" />
            </motion.span>
            <p className="font-display text-xl font-medium tracking-tight">{t.sent}</p>
            <Button variant="secondary" className={PRESS} onClick={() => setSent(false)}>
              {t.another}
            </Button>
          </motion.div>
        ) : (
          <motion.form
            key="form"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE } }}
            exit={{ opacity: 0, y: 12, transition: { duration: 0.16, ease: 'easeIn' } }}
            onSubmit={submit}
            className="grid gap-5 overflow-hidden rounded-surface border border-line bg-raised p-5 shadow-raised sm:p-6"
          >
            <span aria-hidden className="-mx-5 -mt-5 mb-1 block h-1.5 bg-rose sm:-mx-6 sm:-mt-6" />
            <Field label={t.to} hint={t.toHint}>
              {(c) => <Input {...c} value={to} maxLength={60} onChange={(e) => setTo(e.target.value)} autoComplete="off" />}
            </Field>
            <Field label={t.body} hint={`${body.length} / ${BODY_MAX}`}>
              {(c) => (
                <textarea
                  {...c}
                  value={body}
                  maxLength={BODY_MAX}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={t.bodyHint}
                  className={cn(textareaClass, 'min-h-[7lh] [field-sizing:content] max-h-[16lh] text-base leading-relaxed')}
                />
              )}
            </Field>

            <div className="grid gap-2">
              <span className="text-sm font-medium">{t.attach}</span>
              <AnimatePresence mode="popLayout" initial={false}>
                {file && preview ? (
                  <motion.div
                    key="file"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0, transition: { duration: 0.18, ease: EASE } }}
                    exit={{ opacity: 0, transition: { duration: 0.12 } }}
                    className="grid gap-2 rounded-control border border-line bg-sunken p-2"
                  >
                    <Preview kind={kindOf(file)} src={preview} />
                    <div className="flex items-center gap-2 px-1 text-sm text-ink-secondary">
                      <Tooltip text={file.name}>
                        <span className="min-w-0 grow truncate">
                          {file.name}
                        </span>
                      </Tooltip>
                      <span className="tabular-nums">{formatSize(file.size)}</span>
                      <Tooltip text={t.remove}>
                        <Button type="button" size="icon" variant="ghost" aria-label={t.remove} className={PRESS} onClick={() => setFile(null)}>
                          <X className="size-4" />
                        </Button>
                      </Tooltip>
                    </div>
                  </motion.div>
                ) : (
                  <motion.button
                    key="pick"
                    type="button"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1, transition: { duration: 0.18 } }}
                    exit={{ opacity: 0, transition: { duration: 0.12 } }}
                    onClick={() => input.current?.click()}
                    className={cn(
                      'flex min-h-14 items-center gap-3 rounded-control border border-dashed border-line-strong bg-sunken px-4 text-left text-sm text-ink-secondary hover:border-rose hover:text-ink',
                      PRESS,
                    )}
                  >
                    <Paperclip className="size-4 shrink-0" />
                    <span className="grid">
                      <span className="font-semibold text-ink">{t.attach}</span>
                      <span className="text-xs text-ink-tertiary">{t.attachHint}</span>
                    </span>
                  </motion.button>
                )}
              </AnimatePresence>
              <input
                ref={input}
                type="file"
                accept={ACCEPT}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </div>

            <Field label={t.link}>
              {(c) => (
                <div className="relative">
                  <Link2 className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-tertiary" />
                  <Input {...c} type="url" inputMode="url" value={link} maxLength={500} placeholder={t.linkHint} onChange={(e) => setLink(e.target.value)} className="pl-9" />
                </div>
              )}
            </Field>

            <Segmented
              value={anonymous}
              onChange={setAnonymous}
              options={[
                [true, t.anonymous],
                [false, t.signed(name)],
              ]}
            />

            <ErrorNote error={error} />
            <div className="grid gap-2">
              <Button type="submit" disabled={!canSend} className={cn('h-12 bg-rose text-base font-semibold text-on-rose not-disabled:hover:bg-rose-bright', PRESS)}>
                <Heart className="size-4" fill="currentColor" />
                {progress === null ? t.drop : t.sending(progress)}
              </Button>
              {progress !== null && (
                <div className="h-1 overflow-hidden rounded-full bg-sunken" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full origin-left bg-rose transition-transform duration-200" style={{ transform: `scaleX(${progress / 100})` }} />
                </div>
              )}
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}

function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

function Preview({ kind, src }: { kind: MediaKind; src: string }) {
  if (kind === 'image') return <img src={src} alt="" className="max-h-64 w-full rounded-[0.4rem] object-contain outline -outline-offset-1 outline-black/10" />;
  if (kind === 'video') return <video src={src} controls playsInline className="max-h-64 w-full rounded-[0.4rem] bg-black" />;
  return <audio src={src} controls className="w-full" />;
}

const STATUS_TONE = { pending: 'text-ink-tertiary', approved: 'text-rose', hidden: 'text-critical' } as const;

function Mine({ items, open, onChange }: { items: MyValentine[]; open: boolean; onChange: () => Promise<void> }) {
  const [asking, setAsking] = useState<MyValentine | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="grid content-start gap-4">
      <h2 className="border-b border-line pb-2 font-display text-lg font-medium tracking-tight">{t.mine}</h2>
      <ErrorNote error={error} />
      <ul className="grid gap-3">
        <AnimatePresence initial={false}>
          {items.map((v) => {
            const Icon = v.media ? MEDIA_ICON[v.media.kind] : null;
            return (
              <motion.li
                key={v.id}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE } }}
                exit={{ opacity: 0, x: 24, transition: { duration: 0.18, ease: 'easeIn' } }}
                className="grid gap-2 rounded-surface border border-line bg-raised px-4 py-3"
              >
                <div className="flex items-center gap-2">
                  <span className="min-w-0 grow truncate font-semibold">{v.to ? t.forName(v.to) : t.toAll}</span>
                  <span className={cn('text-xs font-semibold', STATUS_TONE[v.status])}>{t.status[v.status]}</span>
                  {open && (
                    <Tooltip text={t.withdraw}>
                      <Button size="icon" variant="ghost" aria-label={t.withdraw} className={PRESS} onClick={() => setAsking(v)}>
                        <Trash2 className="size-4" />
                      </Button>
                    </Tooltip>
                  )}
                </div>
                {v.body && <p className="valentine-text line-clamp-3 text-sm text-ink-secondary">{v.body}</p>}
                {(Icon || v.link || v.anonymous) && (
                  <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-tertiary">
                    {Icon && v.media && (
                      <span className="inline-flex items-center gap-1">
                        <Icon className="size-3.5" /> {t.media[v.media.kind]}, {formatSize(v.media.size)}
                      </span>
                    )}
                    {v.link && (
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <Music className="size-3.5" /> <span className="truncate">{hostOf(v.link)}</span>
                      </span>
                    )}
                    {v.anonymous && <span>{t.anonymous}</span>}
                  </p>
                )}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      <ConfirmDialog
        open={asking !== null}
        title={t.withdrawTitle}
        text={t.withdrawText}
        confirmLabel={t.withdraw}
        cancelLabel={t.cancel}
        danger
        onConfirm={() => {
          const v = asking;
          setAsking(null);
          if (v)
            void del(`/api/valentines/${v.id}`).then(onChange, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
        }}
        onCancel={() => setAsking(null)}
      />
    </section>
  );
}

export function hostOf(link: string): string {
  try {
    return new URL(link).host.replace(/^www\./, '');
  } catch {
    return link;
  }
}
