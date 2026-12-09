import { cn } from '../ui/cn';
import { Megaphone, Pin } from 'lucide-react';
import { type Post } from '../api';
import { formatDate } from '../lib/format';
import { Markdown } from '../lib/markdown';
import { Empty, Loaded, PageHeader } from '../ui';
import { useApi } from '../lib/data';
import { hostOf, useSite } from '../lib/site';
import { sitePages } from '../i18n/uk';

export function NewsPage() {
  const state = useApi<{ posts: Post[] }>('/api/posts');
  const { website } = useSite();
  return (
    <>
      <PageHeader eyebrow={sitePages.newsEyebrow} title={sitePages.newsTitle} lead={sitePages.newsLead(website ? hostOf(website) : null)} />
      <Loaded state={state}>
        {({ posts }) =>
          posts.length === 0 ? (
            <Empty icon={Megaphone}>{sitePages.newsEmpty}</Empty>
          ) : (
            <div className="stagger grid max-w-3xl gap-4">
              {posts.map((p) => (
                <article key={p.id} id={p.id} className={cn('grid scroll-mt-24 gap-3 rounded-surface border bg-raised p-5 shadow-raised sm:p-7', p.pinned ? 'border-accent/40' : 'border-line')}>
                  <div className="flex items-center gap-3 text-xs text-ink-tertiary">
                    {p.pinned && (
                      <span className="inline-flex items-center gap-1 font-bold tracking-wide text-accent uppercase">
                        <Pin className="size-3.5" /> {sitePages.pinned}
                      </span>
                    )}
                    <time dateTime={p.published_at}>{formatDate(p.published_at)}</time>
                  </div>
                  <h2 className="font-display text-xl leading-snug font-medium tracking-tight">{p.title}</h2>
                  <Markdown text={p.body} className="text-ink-secondary" />
                </article>
              ))}
            </div>
          )
        }
      </Loaded>
    </>
  );
}
