import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useMemo } from 'react';

marked.setOptions({ gfm: true, breaks: true });

/**
 * Admin markdown -> HTML via DOMPurify: even our own author doesn't inject scripts. `prose={false}` drops the
 * `prose-hgmk` typography, for a page that sets its own through `className`.
 */
export function Markdown({ text, className = '', prose = true }: { text: string; className?: string; prose?: boolean }) {
  const html = useMemo(() => {
    const raw = marked.parse(text, { async: false });
    return DOMPurify.sanitize(raw, { ADD_ATTR: ['target'] });
  }, [text]);
  return <div className={prose ? `prose-hgmk ${className}` : className} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** List excerpt: markdown without markup (no links inside a link). */
export function plainText(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
