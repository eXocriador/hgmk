import { cn } from '../ui/cn';
import { BookOpen, ExternalLink } from 'lucide-react';
import { Link } from 'wouter';
import { type Page, type PageSummary } from '../api';
import { formatDate } from '../lib/format';
import { Markdown } from '../lib/markdown';
import { Empty, Loaded, PageHeader } from '../ui';
import { useApi } from '../lib/data';
import { useSite } from '../lib/site';
import { info, sitePages } from '../i18n/uk';

/** "Where to ask" guide and freshman FAQ: markdown pages. */
export function InfoPage({ slug }: { slug?: string }) {
  const list = useApi<{ pages: PageSummary[] }>('/api/pages');
  const page = useApi<{ page: Page }>(slug ? `/api/pages/${slug}` : null);
  const { website } = useSite();
  return (
    <>
      <PageHeader eyebrow={info.eyebrow} title={info.title} lead={info.lead} />
      <div className="grid gap-6 md:grid-cols-[15rem_1fr] md:gap-10">
        <nav className="flex content-start gap-1 overflow-x-auto [scrollbar-width:none] md:sticky md:top-24 md:grid md:self-start">
          <Loaded state={list}>
            {({ pages }) => (
              <>
                {pages.map((p) => (
                  <Link
                    key={p.slug}
                    href={`/info/${p.slug}`}
                    className={cn(
                      'shrink-0 rounded-control px-3 py-2 text-sm font-semibold whitespace-nowrap md:border-l-2 md:rounded-l-none',
                      p.slug === slug ? 'bg-accent/10 text-accent md:border-accent' : 'text-ink-secondary hover:bg-lift hover:text-ink md:border-line',
                    )}
                  >
                    {p.title}
                  </Link>
                ))}
                {website && (
                  <a href={website} target="_blank" rel="noreferrer" className="flex shrink-0 items-center gap-1 rounded-control px-3 py-2 text-sm font-semibold whitespace-nowrap text-accent hover:bg-lift md:mt-3">
                    {sitePages.officialSite} <ExternalLink className="size-3.5" />
                  </a>
                )}
              </>
            )}
          </Loaded>
        </nav>
        <div>
          {slug ? (
            <Loaded state={page}>
              {(data) =>
                data && (
                  <article
                    key={data.page.slug}
                    className={cn(
                      'animate-[fade-up_0.35s_var(--ease-out)_both] grid max-w-2xl gap-4 rounded-surface border border-line bg-raised p-5 shadow-raised transition-opacity duration-200 sm:p-8',
                      page.loading && 'opacity-60',
                    )}
                  >
                    <h2 className="font-display text-2xl font-medium tracking-tight">{data.page.title}</h2>
                    <Markdown text={data.page.body} />
                    <p className="border-t border-line pt-3 text-xs text-ink-tertiary">{info.updated(formatDate(data.page.updated_at, true))}</p>
                  </article>
                )
              }
            </Loaded>
          ) : list.data && list.data.pages.length === 0 ? (
            <Empty icon={BookOpen}>{info.empty}</Empty>
          ) : (
            <Empty icon={BookOpen}>{info.pick}</Empty>
          )}
        </div>
      </div>
    </>
  );
}
