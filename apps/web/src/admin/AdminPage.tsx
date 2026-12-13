import { Button } from '../ui/button';
import { Select } from '../ui/select';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { ConfirmDialog } from '../ui/dialog';
import { Input } from '../ui/field';
import { Tag } from '../ui/tag';
import { Tooltip } from '../ui/tooltip';
import { Copy, Pencil, Pin, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { del, get, post, put, upload, type EventItem, type Material, type PageSummary, type Page, type Post, type QuizSummary } from '../api';
import { formatDate, formatDateTime, fromLocalInput, toLocalInput } from '../lib/format';
import { Empty, ErrorNote, Loaded, PageHeader, textareaClass, useAction } from '../ui';
import { useApi } from '../lib/data';
import { adminCommon as ac, adminEvents as ae, adminMaterials as am, adminPages as ap, adminPosts as apo, adminQuizzes as aq } from '../i18n/uk.admin';
import { valentines as vt } from '../i18n/uk.valentines';
import { ValentinesAdmin } from './ValentinesAdmin';

const TABS = [
  ['quizzes', ac.tabs.quizzes],
  ['posts', ac.tabs.posts],
  ['events', ac.tabs.events],
  ['pages', ac.tabs.pages],
  ['materials', ac.tabs.materials],
  ['valentines', vt.admin.tab],
] as const;
type TabId = (typeof TABS)[number][0];

export function AdminPage() {
  const params = useParams<{ tab?: string }>();
  const tab = (TABS.some(([id]) => id === params.tab) ? params.tab : 'quizzes') as TabId;
  return (
    <>
      <PageHeader title={ac.title} lead={ac.lead} />
      <nav className="flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([id, label]) => (
          <Link
            key={id}
            href={`/admin/${id}`}
            className={cn('-mb-px border-b-2 px-3 py-2 text-sm', tab === id ? 'border-accent font-semibold text-accent' : 'border-transparent text-ink-secondary hover:text-ink')}
          >
            {label}
          </Link>
        ))}
      </nav>
      {tab === 'quizzes' && <Quizzes />}
      {tab === 'posts' && <Posts />}
      {tab === 'events' && <Events />}
      {tab === 'pages' && <Pages />}
      {tab === 'materials' && <Materials />}
      {tab === 'valentines' && <ValentinesAdmin />}
    </>
  );
}

function useConfirm() {
  const [pending, setPending] = useState<{ text: string; run: () => void } | null>(null);
  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      title={ac.deleteAsk}
      text={pending?.text ?? ''}
      confirmLabel={ac.delete}
      cancelLabel={ac.cancel}
      danger
      onConfirm={() => {
        pending?.run();
        setPending(null);
      }}
      onCancel={() => setPending(null)}
    />
  );
  return { ask: (text: string, run: () => void) => setPending({ text, run }), dialog };
}

function Row({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-surface border border-line bg-raised px-4 py-3">
      <div className="grid min-w-0 grow gap-0.5">{children}</div>
      <div className="flex gap-1">{actions}</div>
    </li>
  );
}

const iconBtn = (label: string, icon: ReactNode, onClick: () => void) => (
  <Tooltip text={label}>
    <Button size="icon" variant="ghost" aria-label={label} onClick={onClick}>
      {icon}
    </Button>
  </Tooltip>
);

function Quizzes() {
  const state = useApi<{ quizzes: QuizSummary[] }>('/api/admin/quizzes');
  const [, navigate] = useLocation();
  const { act, error } = useAction();
  const confirm = useConfirm();
  const create = () =>
    act(async () => {
      const { id } = await post<{ id: string }>('/api/admin/quizzes', { title: aq.newTitle, questions: [] });
      navigate(`/admin/quizzes/${id}`);
    });
  return (
    <>
      <div className="flex gap-2">
        <Button variant="primary" onClick={create}>
          <Plus className="mr-1 size-4" /> {aq.add}
        </Button>
      </div>
      <ErrorNote error={error} />
      <Loaded state={state}>
        {({ quizzes }) =>
          quizzes.length === 0 ? (
            <Empty>{aq.empty}</Empty>
          ) : (
            <ul className="grid gap-2">
              {quizzes.map((q) => (
                <Row
                  key={q.id}
                  actions={
                    <>
                      {iconBtn(ac.edit, <Pencil className="size-4" />, () => navigate(`/admin/quizzes/${q.id}`))}
                      {iconBtn(ac.copy, <Copy className="size-4" />, () =>
                        void act(async () => {
                          const { id } = await post<{ id: string }>(`/api/admin/quizzes/${q.id}/copy`, {});
                          navigate(`/admin/quizzes/${id}`);
                        }),
                      )}
                      {iconBtn(ac.delete, <Trash2 className="size-4" />, () =>
                        confirm.ask(aq.deleteAsk(q.title), () => void act(() => del(`/api/admin/quizzes/${q.id}`)).then(state.reload)),
                      )}
                    </>
                  }
                >
                  <Link href={`/admin/quizzes/${q.id}`} className="font-semibold hover:underline">
                    {q.title}
                  </Link>
                  <span className="flex flex-wrap items-center gap-2 text-sm text-ink-tertiary">
                    {q.published ? <Tag tone="ok">{ac.published}</Tag> : <Tag>{ac.draft}</Tag>}
                    {q.topic && <Tag tone="accent">{q.topic}</Tag>}
                    {aq.meta(q.count, q.games)}
                    {q.play_runs > 0 && (
                      <>
                        {' · '}
                        <Link href={`/play/top/${q.id}`} className="font-semibold text-accent hover:underline">
                          {aq.playRuns(q.play_runs)}
                        </Link>
                      </>
                    )}
                    {' · '}
                    {formatDate(q.updated_at)}
                  </span>
                </Row>
              ))}
            </ul>
          )
        }
      </Loaded>
      {confirm.dialog}
    </>
  );
}

function Posts() {
  const state = useApi<{ posts: Post[] }>('/api/posts');
  const [editing, setEditing] = useState<Partial<Post> | null>(null);
  const confirm = useConfirm();
  const { act, error } = useAction();
  return (
    <>
      {editing ? (
        <PostForm post={editing} onDone={() => (setEditing(null), void state.reload())} />
      ) : (
        <Button variant="primary" className="justify-self-start" onClick={() => setEditing({ title: '', body: '', pinned: false })}>
          <Plus className="mr-1 size-4" /> {apo.add}
        </Button>
      )}
      <ErrorNote error={error} />
      <Loaded state={state}>
        {({ posts }) => (
          <ul className="grid gap-2">
            {posts.map((p) => (
              <Row
                key={p.id}
                actions={
                  <>
                    {iconBtn(ac.edit, <Pencil className="size-4" />, () => setEditing(p))}
                    {iconBtn(ac.delete, <Trash2 className="size-4" />, () => confirm.ask(ac.quoted(p.title), () => void act(() => del(`/api/admin/posts/${p.id}`)).then(state.reload)))}
                  </>
                }
              >
                <span className="flex items-center gap-2 font-semibold">
                  {p.pinned && <Pin className="size-4 text-accent" />}
                  {p.title}
                </span>
                <span className="text-sm text-ink-tertiary">{formatDate(p.published_at)}</span>
              </Row>
            ))}
          </ul>
        )}
      </Loaded>
      {confirm.dialog}
    </>
  );
}

function PostForm({ post: initial, onDone }: { post: Partial<Post>; onDone: () => void }) {
  const [title, setTitle] = useState(initial.title ?? '');
  const [body, setBody] = useState(initial.body ?? '');
  const [pinned, setPinned] = useState(initial.pinned ?? false);
  const { busy, error, act } = useAction();
  const save = () =>
    act(() => (initial.id ? put(`/api/admin/posts/${initial.id}`, { title, body, pinned }) : post('/api/admin/posts', { title, body, pinned }))).then((ok) => ok && onDone());
  return (
    <Card padding="md" className="grid gap-3">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={apo.title} />
      <textarea rows={8} className={textareaClass} value={body} onChange={(e) => setBody(e.target.value)} placeholder={apo.body} />
      <MarkdownImage onInsert={(md) => setBody((b) => `${b}\n\n${md}`)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} /> {apo.pin}
      </label>
      <ErrorNote error={error} />
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy || !title.trim()} onClick={save}>
          {ac.save}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {ac.cancel}
        </Button>
      </div>
    </Card>
  );
}

function MarkdownImage({ onInsert }: { onInsert: (md: string) => void }) {
  const { busy, error, act } = useAction();
  return (
    <label className="flex items-center gap-2 text-sm text-ink-secondary">
      {apo.insertImage}
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        disabled={busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void act(async () => onInsert(`![](${(await upload(f, 'image')).url})`));
          e.target.value = '';
        }}
      />
      {error && <span className="text-critical">{error}</span>}
    </label>
  );
}

function Events() {
  const state = useApi<{ events: EventItem[] }>('/api/events');
  const [editing, setEditing] = useState<Partial<EventItem> | null>(null);
  const confirm = useConfirm();
  const { act, error } = useAction();
  return (
    <>
      {editing ? (
        <EventForm event={editing} onDone={() => (setEditing(null), void state.reload())} />
      ) : (
        <Button variant="primary" className="justify-self-start" onClick={() => setEditing({})}>
          <Plus className="mr-1 size-4" /> {ae.add}
        </Button>
      )}
      <ErrorNote error={error} />
      <Loaded state={state}>
        {({ events }) => (
          <ul className="grid gap-2">
            {events.length === 0 && <Empty>{ae.empty}</Empty>}
            {events.map((e) => (
              <Row
                key={e.id}
                actions={
                  <>
                    {iconBtn(ac.edit, <Pencil className="size-4" />, () => setEditing(e))}
                    {iconBtn(ac.delete, <Trash2 className="size-4" />, () => confirm.ask(ac.quoted(e.title), () => void act(() => del(`/api/admin/events/${e.id}`)).then(state.reload)))}
                  </>
                }
              >
                <span className="font-semibold">{e.title}</span>
                <span className="text-sm text-ink-tertiary">
                  {formatDateTime(e.starts_at)}
                  {e.place && ` · ${e.place}`}
                </span>
              </Row>
            ))}
          </ul>
        )}
      </Loaded>
      {confirm.dialog}
    </>
  );
}

function EventForm({ event, onDone }: { event: Partial<EventItem>; onDone: () => void }) {
  const [title, setTitle] = useState(event.title ?? '');
  const [description, setDescription] = useState(event.description ?? '');
  const [place, setPlace] = useState(event.place ?? '');
  const [starts, setStarts] = useState(event.starts_at ? toLocalInput(event.starts_at) : '');
  const [ends, setEnds] = useState(event.ends_at ? toLocalInput(event.ends_at) : '');
  const { busy, error, act } = useAction();
  const save = () => {
    const body = { title, description, place: place.trim() || null, startsAt: fromLocalInput(starts), endsAt: ends ? fromLocalInput(ends) : null };
    return act(() => (event.id ? put(`/api/admin/events/${event.id}`, body) : post('/api/admin/events', body))).then((ok) => ok && onDone());
  };
  return (
    <Card padding="md" className="grid gap-3">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={ae.title} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm text-ink-secondary">
          {ae.starts}
          <Input type="datetime-local" value={starts} onChange={(e) => setStarts(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm text-ink-secondary">
          {ae.ends}
          <Input type="datetime-local" value={ends} onChange={(e) => setEnds(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm text-ink-secondary">
          {ae.place}
          <Input value={place} onChange={(e) => setPlace(e.target.value)} placeholder={ae.placeHint} />
        </label>
      </div>
      <p className="text-xs text-ink-tertiary">{ae.publicNote}</p>
      <textarea rows={4} className={textareaClass} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={ae.description} />
      <ErrorNote error={error} />
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy || !title.trim() || !starts} onClick={save}>
          {ac.save}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {ac.cancel}
        </Button>
      </div>
    </Card>
  );
}

function Pages() {
  const state = useApi<{ pages: PageSummary[] }>('/api/pages');
  const [editing, setEditing] = useState<Partial<Page> | null>(null);
  const confirm = useConfirm();
  const { act, error } = useAction();
  const open = (slug: string) => void act(async () => setEditing((await get<{ page: Page }>(`/api/pages/${slug}`)).page));
  return (
    <>
      {editing ? (
        <PageForm page={editing} onDone={() => (setEditing(null), void state.reload())} />
      ) : (
        <Button variant="primary" className="justify-self-start" onClick={() => setEditing({ slug: '', title: '', body: '', sort: 0 })}>
          <Plus className="mr-1 size-4" /> {ap.add}
        </Button>
      )}
      <ErrorNote error={error} />
      <Loaded state={state}>
        {({ pages }) => (
          <ul className="grid gap-2">
            {pages.map((p) => (
              <Row
                key={p.slug}
                actions={
                  <>
                    {iconBtn(ac.edit, <Pencil className="size-4" />, () => open(p.slug))}
                    {iconBtn(ac.delete, <Trash2 className="size-4" />, () => confirm.ask(ac.quoted(p.title), () => void act(() => del(`/api/admin/pages/${p.slug}`)).then(state.reload)))}
                  </>
                }
              >
                <span className="font-semibold">{p.title}</span>
                <span className="text-sm text-ink-tertiary">/info/{p.slug}</span>
              </Row>
            ))}
          </ul>
        )}
      </Loaded>
      {confirm.dialog}
    </>
  );
}

function PageForm({ page, onDone }: { page: Partial<Page>; onDone: () => void }) {
  const [slug, setSlug] = useState(page.slug ?? '');
  const [title, setTitle] = useState(page.title ?? '');
  const [body, setBody] = useState(page.body ?? '');
  const [sort, setSort] = useState(String(page.sort ?? 0));
  const { busy, error, act } = useAction();
  const save = () => act(() => put(`/api/admin/pages/${page.slug || slug}`, { slug, title, body, sort: Number(sort) || 0 })).then((ok) => ok && onDone());
  return (
    <Card padding="md" className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_6rem]">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={ap.title} />
        <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} placeholder={ap.slug} />
        <Input value={sort} onChange={(e) => setSort(e.target.value)} inputMode="numeric" aria-label={ap.sort} />
      </div>
      <textarea rows={14} className={textareaClass} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Markdown" />
      <MarkdownImage onInsert={(md) => setBody((b) => `${b}\n\n${md}`)} />
      <ErrorNote error={error} />
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy || !title.trim() || !slug} onClick={save}>
          {ac.save}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {ac.cancel}
        </Button>
      </div>
    </Card>
  );
}

function Materials() {
  const state = useApi<{ materials: Material[] }>('/api/materials');
  const confirm = useConfirm();
  const { act, error } = useAction();
  const [adding, setAdding] = useState(false);
  return (
    <>
      {adding ? (
        <MaterialForm
          known={state.data?.materials ?? []}
          onDone={() => {
            setAdding(false);
            void state.reload();
          }}
        />
      ) : (
        <Button variant="primary" className="justify-self-start" onClick={() => setAdding(true)}>
          <Plus className="mr-1 size-4" /> {am.add}
        </Button>
      )}
      <ErrorNote error={error} />
      <Loaded state={state}>
        {({ materials }) => (
          <ul className="grid gap-2">
            {materials.map((m) => (
              <Row key={m.id} actions={iconBtn(ac.delete, <Trash2 className="size-4" />, () => confirm.ask(am.deleteAsk(m.title), () => void act(() => del(`/api/admin/materials/${m.id}`)).then(state.reload)))}>
                <span className="font-semibold">{m.title}</span>
                <span className="text-sm text-ink-tertiary">
                  {m.specialty} · {am.course(m.course)} · {m.subject} · {m.file_name ?? m.url}
                </span>
              </Row>
            ))}
          </ul>
        )}
      </Loaded>
      {confirm.dialog}
    </>
  );
}

function MaterialForm({ known, onDone }: { known: Material[]; onDone: () => void }) {
  const [specialty, setSpecialty] = useState(known[0]?.specialty ?? '');
  const [course, setCourse] = useState(known[0]?.course ?? 1);
  const [subject, setSubject] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const { busy, error, act } = useAction();
  const save = () =>
    act(async () => {
      const fileId = file ? (await upload(file, 'file')).id : null;
      await post('/api/admin/materials', { specialty, course, subject, title, description, fileId, url: url.trim() || null });
    }).then((ok) => ok && onDone());
  const specialties = [...new Set(known.map((m) => m.specialty))];
  const subjects = [...new Set(known.filter((m) => m.specialty === specialty).map((m) => m.subject))];
  return (
    <Card padding="md" className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_2fr]">
        <Input list="specialties" value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder={am.specialty} />
        <Select aria-label={am.course(course)} value={course} onChange={(e) => setCourse(Number(e.target.value))}>
          {[1, 2, 3, 4].map((c) => (
            <option key={c} value={c}>
              {am.course(c)}
            </option>
          ))}
        </Select>
        <Input list="subjects" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={am.subject} />
        <datalist id="specialties">{specialties.map((s) => <option key={s} value={s}>{s}</option>)}</datalist>
        <datalist id="subjects">{subjects.map((s) => <option key={s} value={s}>{s}</option>)}</datalist>
      </div>
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={am.title} />
      <textarea rows={2} className={textareaClass} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={am.description} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm text-ink-secondary">
          {am.file}
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <label className="grid gap-1 text-sm text-ink-secondary">
          {am.url}
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </label>
      </div>
      <ErrorNote error={error} />
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy || !specialty.trim() || !subject.trim() || !title.trim() || (!file && !url.trim())} onClick={save}>
          {busy ? ac.loading : am.submit}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {ac.cancel}
        </Button>
      </div>
    </Card>
  );
}
