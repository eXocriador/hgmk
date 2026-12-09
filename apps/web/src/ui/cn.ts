import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * `clsx` + `tailwind-merge`: join class values and let the later of two conflicting utilities win.
 *
 * tailwind-merge only knows the scales Tailwind ships. `rounded-control` and `shadow-float` come from tokens.css, so
 * plain `twMerge` would keep both of `cn('rounded-control', 'rounded-surface')` and let stylesheet order decide. The
 * scales below teach it those names. Colours need nothing: any `bg-*` / `text-*` that is not a size counts as a colour.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ['control', 'surface'],
      shadow: ['raised', 'float', 'modal'],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return merge(clsx(inputs));
}
