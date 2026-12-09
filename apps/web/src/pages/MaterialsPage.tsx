import { Input } from '../ui/field';
import { Download, ExternalLink, FileText, FolderOpen, Link2, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Material } from '../api';
import { formatSize } from '../lib/format';
import { Empty, Loaded, PageHeader, selectClass } from '../ui';
import { useApi } from '../lib/data';
import { materials as mt } from '../i18n/uk.pages';

/** Materials: specialty -> year -> course, with search. */
export function MaterialsPage() {
  const state = useApi<{ materials: Material[] }>('/api/materials');
  return (
    <>
      <PageHeader eyebrow={mt.eyebrow} title={mt.title} lead={mt.lead} />
      <Loaded state={state}>{({ materials }) => <Browser materials={materials} />}</Loaded>
    </>
  );
}

function Browser({ materials }: { materials: Material[] }) {
  const specialties = useMemo(() => [...new Set(materials.map((m) => m.specialty))], [materials]);
  const [specialty, setSpecialty] = useState('');
  const [course, setCourse] = useState('');
  const [query, setQuery] = useState('');
  const filtered = materials.filter(
    (m) =>
      (!specialty || m.specialty === specialty) &&
      (!course || String(m.course) === course) &&
      (!query || `${m.title} ${m.subject} ${m.description}`.toLowerCase().includes(query.toLowerCase())),
  );
  const bySubject = new Map<string, Material[]>();
  for (const m of filtered) {
    const k = mt.group(m.specialty, m.course, m.subject);
    bySubject.set(k, [...(bySubject.get(k) ?? []), m]);
  }

  if (materials.length === 0) return <Empty icon={FolderOpen}>{mt.empty}</Empty>;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr_3fr]">
        <select className={selectClass} value={specialty} onChange={(e) => setSpecialty(e.target.value)} aria-label={mt.specialty}>
          <option value="">{mt.allSpecialties}</option>
          {specialties.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select className={selectClass} value={course} onChange={(e) => setCourse(e.target.value)} aria-label={mt.course}>
          <option value="">{mt.allCourses}</option>
          {[1, 2, 3, 4].map((c) => (
            <option key={c} value={c}>
              {mt.courseN(c)}
            </option>
          ))}
        </select>
        <label className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-tertiary" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={mt.search} className="pl-9" aria-label={mt.searchLabel} />
        </label>
      </div>
      {bySubject.size === 0 ? (
        <Empty icon={Search}>{mt.nothing}</Empty>
      ) : (
        <div className="stagger grid gap-8">
          {[...bySubject].map(([key, items]) => {
            const [spec, course, subject] = key.split(' · ');
            return (
              <section key={key} className="grid gap-2">
                <div className="grid gap-0.5 border-b border-line pb-2">
                  <span className="text-xs font-bold tracking-[0.12em] text-accent uppercase">
                    {spec} · {course}
                  </span>
                  <h2 className="font-display text-lg font-medium tracking-tight">{subject}</h2>
                </div>
                <ul className="grid">
                  {items.map((m) => {
                    const href = m.file_id ? `/api/files/${m.file_id}` : m.url;
                    const ext = m.file_name?.split('.').pop()?.slice(0, 4).toUpperCase();
                    const body = (
                      <>
                        <span className="grid size-10 shrink-0 place-items-center rounded-control bg-accent/10 text-[0.65rem] font-extrabold tracking-wide text-accent">
                          {m.file_id ? ext || <FileText className="size-4" /> : <Link2 className="size-4" />}
                        </span>
                        <span className="grid min-w-0 grow gap-0.5">
                          <strong className="font-bold group-hover:text-accent">{m.title}</strong>
                          {m.description && <span className="text-sm text-ink-secondary">{m.description}</span>}
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-sm text-ink-tertiary">
                          {m.file_id ? (
                            <>
                              {m.file_size ? formatSize(m.file_size) : mt.file} <Download className="size-4" />
                            </>
                          ) : (
                            <>
                              {m.url ? hostOf(m.url) : ''} <ExternalLink className="size-4" />
                            </>
                          )}
                        </span>
                      </>
                    );
                    return (
                      <li key={m.id}>
                        {href ? (
                          <a href={href} target="_blank" rel="noreferrer" className="group -mx-2 flex items-center gap-4 rounded-control px-2 py-3 transition-colors hover:bg-lift">
                            {body}
                          </a>
                        ) : (
                          <div className="flex items-center gap-4 py-3">{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return mt.link;
  }
}
