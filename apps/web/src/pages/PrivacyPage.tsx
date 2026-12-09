import { Link } from 'wouter';
import { sitePages } from '../i18n/uk';
import { useApi } from '../lib/data';
import { Markdown } from '../lib/markdown';
import { Loaded } from '../ui';

/**
 * Privacy policy. Available WITHOUT a profile (App renders it before name choice): people must read what we collect
 * before their first game. The text is the operator's: Markdown from the site config (`GET /api/site/privacy`), a
 * generic template when the deployment has none.
 */
export function PrivacyText() {
  const state = useApi<{ markdown: string }>('/api/site/privacy');
  return (
    <Loaded state={state}>
      {({ markdown }) => (
        <Markdown
          text={markdown}
          prose={false}
          className="grid gap-5 text-sm leading-relaxed text-ink-secondary [&_a]:font-semibold [&_a]:text-accent [&_a]:underline-offset-2 [&_a:hover]:underline [&_h2]:mt-2 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-medium [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-ink [&_ul]:grid [&_ul]:gap-1.5"
        />
      )}
    </Loaded>
  );
}

/** Page in the shell for those who already have a profile. */
export function PrivacyPage() {
  return (
    <div className="grid max-w-3xl gap-6">
      <header className="grid gap-2">
        <p className="text-sm font-semibold text-accent">{sitePages.privacyEyebrow}</p>
        <h1 className="font-display text-3xl font-medium tracking-tight">{sitePages.privacyTitle}</h1>
      </header>
      <PrivacyText />
      <Link href="/" className="text-sm font-semibold text-accent">
        {sitePages.backHome}
      </Link>
    </div>
  );
}
