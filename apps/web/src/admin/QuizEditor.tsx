import { Button } from '../ui/button';
import { Select } from '../ui/select';
import { Card } from '../ui/card';
import { cn } from '../ui/cn';
import { Input } from '../ui/field';
import { Tag } from '../ui/tag';
import { Tooltip } from '../ui/tooltip';
import { QUESTION_TYPE_LABEL, QUESTION_TYPES, QUIZ_THEME_LABEL, QUIZ_THEMES, questionProblem, type LatLng, type Question, type QuestionType, type QuizTheme } from '@hgmk/protocol';
import { ArrowDown, ArrowUp, Copy, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { put, upload, type Quiz } from '../api';
import { MapPick } from '../arena/lazy-map';
import { answerStyle, Shape } from '../arena/parts';
import { quizEditor as qe } from '../i18n/uk';
import { adminCommon as ac, quizEditorMore as qm } from '../i18n/uk.admin';
import { ErrorNote, Loaded, textareaClass, useAction } from '../ui';
import { useApi } from '../lib/data';
import { currentSite } from '../lib/site';

/**
 * Quiz editor. Saved whole (questions are jsonb); a draft may be saved with
 * errors, publishing may not: the server checks with the same `questionProblem`
 * shown here under each question.
 */

/** A new map question starts at the league city (site config). */
const home = (): LatLng => ({ lat: currentSite().league.latitude, lng: currentSite().league.longitude });

export function blankQuestion(type: QuestionType, text = ''): Question {
  const base = { text, image: null, explanation: null };
  switch (type) {
    case 'single':
      return { type, ...base, time: 20, speed: true, options: ['', '', '', ''], correct: 0 };
    case 'multi':
      return { type, ...base, time: 30, speed: true, options: ['', '', '', ''], correct: [] };
    case 'number':
      return { type, ...base, time: 30, speed: false, correct: 0, tolerance: 1, range: 10, unit: null };
    case 'map':
      return { type, ...base, time: 40, speed: false, correct: home(), radiusKm: 5, maxKm: 100, view: { center: home(), zoom: 7 } };
    case 'order':
      return { type, ...base, time: 40, speed: false, items: ['', '', '', ''] };
    case 'poll':
      return { type, ...base, time: 20, speed: false, options: ['', ''] };
    case 'wordcloud':
      return { type, ...base, time: 30, speed: false };
  }
}

/** Changing the type keeps text, image, explanation and, where possible, options. */
function convert(q: Question, type: QuestionType): Question {
  const next = blankQuestion(type, q.text);
  const carried = { ...next, image: q.image ?? null, explanation: q.explanation ?? null } as Question;
  const opts = 'options' in q ? q.options : q.type === 'order' ? q.items : null;
  if (opts && 'options' in carried) carried.options = opts.slice(0, 6);
  if (opts && carried.type === 'order') carried.items = opts.slice(0, 8);
  return carried;
}

export function QuizEditor({ id }: { id: string }) {
  const state = useApi<{ quiz: Quiz }>(`/api/admin/quizzes/${id}`);
  return <Loaded state={state}>{({ quiz }) => <Editor initial={quiz} />}</Loaded>;
}

function Editor({ initial }: { initial: Quiz }) {
  const [quiz, setQuiz] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const { busy, error, act, setError } = useAction();
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const update = (patch: Partial<Quiz>) => {
    setQuiz((q) => ({ ...q, ...patch }));
    setDirty(true);
  };
  const setQuestion = (i: number, q: Question) => update({ questions: quiz.questions.map((x, j) => (j === i ? q : x)) });
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= quiz.questions.length) return;
    const next = [...quiz.questions];
    [next[i], next[j]] = [next[j]!, next[i]!];
    update({ questions: next });
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const save = (patch: Partial<Quiz> = {}) => {
    const body = { ...quiz, ...patch };
    return act(async () => {
      await put(`/api/admin/quizzes/${quiz.id}`, {
        title: body.title,
        description: body.description,
        topic: body.topic || null,
        questions: body.questions,
        published: body.published,
        practice: body.practice,
        theme: body.theme ?? null,
      });
      setQuiz(body);
      setDirty(false);
      setSavedAt(new Date());
    });
  };

  const problems = quiz.questions.map(questionProblem);
  const problemCount = problems.filter(Boolean).length;

  return (
    <div className="grid gap-6">
      <div className="sticky top-[6.5rem] z-10 -mx-4 flex flex-wrap items-center gap-2 border-b border-line bg-page/95 px-4 py-2 backdrop-blur">
        <Link href="/admin/quizzes" className="text-sm text-ink-secondary hover:text-ink">
          {qm.back}
        </Link>
        <Link href={`/play/top/${quiz.id}`} className="ml-2 text-sm font-semibold text-accent hover:underline">
          {qm.ranking}
        </Link>
        <span className="grow" />
        {problemCount > 0 && <Tag tone="caution">{qm.withProblems(problemCount)}</Tag>}
        {quiz.published ? <Tag tone="ok">{ac.published}</Tag> : <Tag>{ac.draft}</Tag>}
        <span className="text-xs text-ink-tertiary">{dirty ? qm.unsaved : savedAt ? qm.saved(savedAt.toLocaleTimeString('uk-UA')) : ''}</span>
        {quiz.published ? (
          <Button onClick={() => void save({ published: false })} disabled={busy}>
            {qm.unpublish}
          </Button>
        ) : (
          <Button onClick={() => void save({ published: true })} disabled={busy || problemCount > 0 || quiz.questions.length === 0}>
            {qm.publish}
          </Button>
        )}
        <Button variant="primary" onClick={() => void save()} disabled={busy || !dirty}>
          {ac.save}
        </Button>
      </div>
      <ErrorNote error={error} />

      <Card className="grid gap-3">
        <Input value={quiz.title} onChange={(e) => update({ title: e.target.value })} placeholder={qe.title} aria-label={qe.title} className="h-12 text-lg font-semibold" />
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
          <label className="grid gap-1 text-sm text-ink-secondary">
            {qe.topic}
            <Input value={quiz.topic ?? ''} onChange={(e) => update({ topic: e.target.value })} placeholder={qe.topicHint} />
          </label>
          <label className="grid gap-1 text-sm text-ink-secondary">
            {qe.description}
            <Input value={quiz.description} onChange={(e) => update({ description: e.target.value })} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={quiz.practice} onChange={(e) => update({ practice: e.target.checked })} />
          {qm.practice}
        </label>
        <label className="flex flex-wrap items-center gap-2 text-sm">
          {qm.theme}
          <Select
            aria-label={qm.theme}
            value={quiz.theme ?? ''}
            onChange={(e) => update({ theme: (e.target.value || null) as QuizTheme | null })}
            className="w-auto"
          >
            <option value="">{qm.themeDefault}</option>
            {QUIZ_THEMES.map((t) => (
              <option key={t} value={t}>
                {QUIZ_THEME_LABEL[t]}
              </option>
            ))}
          </Select>
        </label>
      </Card>

      {quiz.questions.map((q, i) => (
        <QuestionCard
          key={i}
          index={i}
          q={q}
          problem={problems[i] ?? null}
          last={i === quiz.questions.length - 1}
          onChange={(nq) => setQuestion(i, nq)}
          onMove={(d) => move(i, d)}
          onCopy={() => update({ questions: [...quiz.questions.slice(0, i + 1), structuredClone(q), ...quiz.questions.slice(i + 1)] })}
          onDelete={() => update({ questions: quiz.questions.filter((_, j) => j !== i) })}
          onError={setError}
        />
      ))}

      <Card variant="sunken" padding="md" className="grid gap-2">
        <span className="text-sm text-ink-secondary">{qm.addQuestion}</span>
        <div className="flex flex-wrap gap-2">
          {QUESTION_TYPES.map((t) => (
            <Button key={t} size="sm" onClick={() => update({ questions: [...quiz.questions, blankQuestion(t)] })}>
              <Plus className="mr-1 size-3.5" />
              {QUESTION_TYPE_LABEL[t]}
            </Button>
          ))}
        </div>
      </Card>
    </div>
  );
}

function QuestionCard({
  index,
  q,
  problem,
  last,
  onChange,
  onMove,
  onCopy,
  onDelete,
  onError,
}: {
  index: number;
  q: Question;
  problem: string | null;
  last: boolean;
  onChange: (q: Question) => void;
  onMove: (d: -1 | 1) => void;
  onCopy: () => void;
  onDelete: () => void;
  onError: (e: string | null) => void;
}) {
  const set = (patch: Partial<Question>) => onChange({ ...q, ...patch } as Question);
  const [uploading, setUploading] = useState(false);

  return (
    <Card padding="md" className={cn('grid gap-3', problem && 'border-caution/60')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold text-ink-tertiary tabular-nums">{index + 1}</span>
        <Select size="sm" className="w-auto" aria-label={qe.type} value={q.type} onChange={(e) => onChange(convert(q, e.target.value as QuestionType))}>
          {QUESTION_TYPES.map((t) => (
            <option key={t} value={t}>
              {QUESTION_TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-1 text-sm text-ink-secondary">
          <Input size="sm" className="w-16" inputMode="numeric" aria-label={qe.time} value={String(q.time)} onChange={(e) => set({ time: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
          {qe.seconds}
        </label>
        <Tooltip text={qm.speedHint}>
          <label className="flex items-center gap-1 text-sm text-ink-secondary">
            <input type="checkbox" checked={q.speed} onChange={(e) => set({ speed: e.target.checked })} /> {qm.speed}
          </label>
        </Tooltip>
        <span className="grow" />
        <Button size="icon" variant="ghost" aria-label={qm.up} disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp className="size-4" />
        </Button>
        <Button size="icon" variant="ghost" aria-label={qm.down} disabled={last} onClick={() => onMove(1)}>
          <ArrowDown className="size-4" />
        </Button>
        <Button size="icon" variant="ghost" aria-label={qm.duplicate} onClick={onCopy}>
          <Copy className="size-4" />
        </Button>
        <Button size="icon" variant="ghost" aria-label={ac.delete} onClick={onDelete}>
          <Trash2 className="size-4" />
        </Button>
      </div>

      <textarea rows={2} className={cn(textareaClass, 'text-base font-medium')} value={q.text} onChange={(e) => set({ text: e.target.value })} placeholder={qe.text} aria-label={qe.text} />

      <div className="flex flex-wrap items-center gap-3">
        {q.image ? (
          <div className="relative">
            <img src={q.image} alt="" className="h-24 rounded-control object-cover" />
            <button className="absolute -top-2 -right-2 rounded-full bg-raised p-1 shadow-raised" aria-label={qm.removeImage} onClick={() => set({ image: null })}>
              <X className="size-3.5" />
            </button>
          </div>
        ) : (
          <label className={cn('flex cursor-pointer items-center gap-1 text-sm text-accent', uploading && 'opacity-50')}>
            <ImagePlus className="size-4" /> {uploading ? ac.loading : qm.image}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              disabled={uploading}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (!f) return;
                setUploading(true);
                onError(null);
                try {
                  set({ image: (await upload(f, 'image')).url });
                } catch (err) {
                  onError(err instanceof Error ? err.message : qm.uploadFailed);
                } finally {
                  setUploading(false);
                }
              }}
            />
          </label>
        )}
      </div>

      <TypeFields q={q} onChange={onChange} />

      <textarea
        rows={2}
        className={textareaClass}
        value={q.explanation ?? ''}
        onChange={(e) => set({ explanation: e.target.value || null })}
        placeholder={qe.explanationHint}
        aria-label={qe.explanation}
      />
      {problem && <p className="text-sm text-caution">{problem}</p>}
    </Card>
  );
}

function OptionsEditor({
  options,
  isCorrect,
  toggle,
  onChange,
  max,
}: {
  options: string[];
  isCorrect?: (i: number) => boolean;
  toggle?: (i: number) => void;
  onChange: (o: string[]) => void;
  max: number;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((o, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className={cn('grid size-9 shrink-0 place-items-center rounded-control text-white', answerStyle(i))}>
            <Shape i={i} className="size-5 text-sm" />
          </span>
          <Input value={o} onChange={(e) => onChange(options.map((x, j) => (j === i ? e.target.value : x)))} placeholder={qe.option(i + 1)} aria-label={qe.option(i + 1)} />
          {toggle && (
            <Tooltip text={qm.correctAnswer}>
              <label className="flex shrink-0 items-center gap-1 text-xs text-ink-secondary">
                <input type="checkbox" aria-label={qe.correct(i + 1)} checked={isCorrect?.(i) ?? false} onChange={() => toggle(i)} /> <span aria-hidden="true">✓</span>
              </label>
            </Tooltip>
          )}
          {options.length > 2 && (
            <Button size="icon" variant="ghost" aria-label={qm.removeOption} onClick={() => onChange(options.filter((_, j) => j !== i))}>
              <X className="size-4" />
            </Button>
          )}
        </div>
      ))}
      {options.length < max && (
        <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => onChange([...options, ''])}>
          <Plus className="mr-1 size-3.5" /> {qm.addOption}
        </Button>
      )}
    </div>
  );
}

function NumField({ label, value, onChange, hint }: { label: string; value: number; onChange: (n: number) => void; hint?: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => {
    if (Number(text.replace(',', '.')) !== value) setText(String(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <Tooltip text={hint}>
      <label className="grid gap-1 text-sm text-ink-secondary">
        {label}
        <Input
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value.replace(',', '.'));
            if (Number.isFinite(n) && e.target.value.trim() !== '') onChange(n);
          }}
        />
      </label>
    </Tooltip>
  );
}

function TypeFields({ q, onChange }: { q: Question; onChange: (q: Question) => void }) {
  switch (q.type) {
    case 'single': {
      // Removing an option shifts the correct index.
      const setOptions = (options: string[]) => onChange({ ...q, options, correct: Math.min(q.correct, options.length - 1) });
      return <OptionsEditor options={q.options} max={6} isCorrect={(i) => q.correct === i} toggle={(i) => onChange({ ...q, correct: i })} onChange={setOptions} />;
    }
    case 'multi':
      return (
        <OptionsEditor
          options={q.options}
          max={6}
          isCorrect={(i) => q.correct.includes(i)}
          toggle={(i) => onChange({ ...q, correct: q.correct.includes(i) ? q.correct.filter((c) => c !== i) : [...q.correct, i].sort() })}
          onChange={(options) => onChange({ ...q, options, correct: q.correct.filter((c) => c < options.length) })}
        />
      );
    case 'poll':
      return <OptionsEditor options={q.options} max={6} onChange={(options) => onChange({ ...q, options })} />;
    case 'number':
      return (
        <div className="grid gap-3 sm:grid-cols-4">
          <NumField label={qm.numberCorrect} value={q.correct} onChange={(correct) => onChange({ ...q, correct })} />
          <label className="grid gap-1 text-sm text-ink-secondary">
            {qm.unit}
            <Input value={q.unit ?? ''} onChange={(e) => onChange({ ...q, unit: e.target.value || null })} placeholder={qm.unitHint} />
          </label>
          <NumField label={qm.tolerance} value={q.tolerance} onChange={(tolerance) => onChange({ ...q, tolerance })} />
          <NumField label={qm.range} value={q.range} onChange={(range) => onChange({ ...q, range })} />
        </div>
      );
    case 'map':
      return <MapFields q={q} onChange={onChange} />;
    case 'order':
      return (
        <div className="grid gap-2">
          <p className="text-sm text-ink-secondary">{qm.orderHint}</p>
          {q.items.map((it, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="w-6 text-center font-bold text-ink-tertiary tabular-nums">{i + 1}</span>
              <Input value={it} onChange={(e) => onChange({ ...q, items: q.items.map((x, j) => (j === i ? e.target.value : x)) })} aria-label={qe.item(i + 1)} />
              {q.items.length > 3 && (
                <Button size="icon" variant="ghost" aria-label={qm.remove} onClick={() => onChange({ ...q, items: q.items.filter((_, j) => j !== i) })}>
                  <X className="size-4" />
                </Button>
              )}
            </div>
          ))}
          {q.items.length < 8 && (
            <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => onChange({ ...q, items: [...q.items, ''] })}>
              <Plus className="mr-1 size-3.5" /> {qm.addItem}
            </Button>
          )}
        </div>
      );
    case 'wordcloud':
      return <p className="text-sm text-ink-secondary">{qm.wordcloudHint}</p>;
  }
}

function MapFields({ q, onChange }: { q: Extract<Question, { type: 'map' }>; onChange: (q: Question) => void }) {
  return (
    <div className="grid gap-3">
      <p className="text-sm text-ink-secondary">
        {qm.mapHint}
      </p>
      <MapPick view={q.view} value={q.correct} onPick={(correct) => onChange({ ...q, correct })} className="h-80" />
      <div className="grid gap-3 sm:grid-cols-4">
        <NumField label={qm.radiusKm} value={q.radiusKm} onChange={(radiusKm) => onChange({ ...q, radiusKm })} />
        <NumField label={qm.maxKm} value={q.maxKm} onChange={(maxKm) => onChange({ ...q, maxKm })} />
        <NumField label={qm.zoom} value={q.view.zoom} onChange={(zoom) => onChange({ ...q, view: { ...q.view, zoom: Math.round(zoom) } })} />
        <Button className="self-end" onClick={() => onChange({ ...q, view: { ...q.view, center: q.correct } })}>
          {qm.centerOnAnswer}
        </Button>
      </div>
      <p className="text-xs text-ink-tertiary">
        {qm.mapNote(`${q.correct.lat.toFixed(4)}, ${q.correct.lng.toFixed(4)}`, `${q.view.center.lat.toFixed(3)}, ${q.view.center.lng.toFixed(3)}`)}
      </p>
    </div>
  );
}
