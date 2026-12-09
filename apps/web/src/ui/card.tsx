import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from './cn';

/**
 * A surface. `raised` floats over the page (a dialog's body, a panel); `flat` is a bordered region inside a page;
 * `sunken` is a well. Depth comes from tone first; only `raised` adds a shadow.
 */
export const cardVariants = cva('rounded-surface border border-line text-ink', {
  variants: {
    variant: {
      raised: 'bg-raised shadow-raised',
      flat: 'bg-page',
      sunken: 'bg-sunken',
    },
    padding: {
      none: '',
      md: 'p-4',
      lg: 'p-6',
    },
  },
  defaultVariants: { variant: 'raised', padding: 'lg' },
});

export interface CardProps extends ComponentProps<'div'>, VariantProps<typeof cardVariants> {}

export function Card({ className, variant, padding, ...props }: CardProps) {
  return <div className={cn(cardVariants({ variant, padding }), className)} {...props} />;
}
