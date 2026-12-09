import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './cn';

/**
 * A short label beside a value: "admin", "draft", "live". Colour is the meaning; the fill is the same colour at low
 * strength, so a tag reads as tinted text, not as a button.
 */
export const tagVariants = cva('inline-flex items-center gap-1 rounded-full font-medium whitespace-nowrap select-none align-middle', {
  variants: {
    tone: {
      neutral: 'bg-chip text-ink-secondary',
      accent: 'bg-accent/15 text-accent',
      ok: 'bg-ok/12 text-ok',
      caution: 'bg-caution/12 text-caution',
      critical: 'bg-critical/12 text-critical',
    },
    size: {
      sm: 'px-1.5 py-px text-xs',
      md: 'px-2 py-0.5 text-sm',
    },
  },
  defaultVariants: { tone: 'neutral', size: 'sm' },
});

export interface TagProps extends ComponentProps<'span'>, VariantProps<typeof tagVariants> {
  /** A dot of the tag's own colour before the text. */
  dot?: boolean;
}

export function Tag({ className, tone, size, dot = false, children, ...props }: TagProps) {
  return (
    <span className={cn(tagVariants({ tone, size }), className)} {...props}>
      {dot && <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}
