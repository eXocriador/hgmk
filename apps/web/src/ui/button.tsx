import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { useId, type ComponentProps, type MouseEvent } from 'react';
import { cn } from './cn';
import { Tooltip } from './tooltip';

/**
 * The button. State is colour, not a box that appears: hover brightens the fill or lifts the ground, it never adds a
 * border.
 *
 * `asChild` renders the child element with these classes: a link that must look like a button
 * (`<Button asChild><a href=…>`) stays an `<a>`, with its navigation and its semantics.
 */
export const buttonVariants = cva(
  [
    'inline-flex items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap select-none',
    'transition-colors duration-150 cursor-pointer',
    'disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus',
  ],
  {
    // `not-disabled:not-aria-disabled:hover:`, not `enabled:hover:`: `:enabled` never matches an `<a>`, so a link rendered through
    // `asChild` would lose its hover.
    variants: {
      variant: {
        primary: 'bg-accent text-on-accent not-disabled:not-aria-disabled:hover:bg-accent-bright',
        secondary: 'border border-line bg-raised text-ink not-disabled:not-aria-disabled:hover:bg-lift',
        ghost: 'text-ink-secondary not-disabled:not-aria-disabled:hover:bg-lift not-disabled:not-aria-disabled:hover:text-ink',
        danger: 'bg-critical text-on-critical not-disabled:not-aria-disabled:hover:opacity-90',
        link: 'text-accent underline underline-offset-2 not-disabled:not-aria-disabled:hover:text-accent-bright',
      },
      size: {
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-4 text-sm',
        icon: 'size-9',
      },
    },
    // A link is text in a line: whatever size was asked for, it keeps no box.
    compoundVariants: [{ variant: 'link', className: 'h-auto px-1 py-0.5' }],
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
);

export interface ButtonProps extends ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Why the action cannot run now: the button stays focusable and looks off, a click does nothing, the reason shows. */
  reason?: string | false | null | undefined;
}

export function Button({ className, variant, size, asChild = false, type, reason, disabled, onClick, children, ...props }: ButtonProps) {
  const id = useId();
  const face = cn(buttonVariants({ variant, size }), className);
  if (asChild) return <Slot className={face} onClick={onClick} {...props}>{children}</Slot>;
  // `type="button"` by default: a button inside a form must not submit it unless asked to.
  if (!reason)
    return (
      <button type={type ?? 'button'} className={face} disabled={disabled} onClick={onClick} {...props}>
        {children}
      </button>
    );
  // A click, Enter or Space, and a form's implicit submit all arrive here as a click.
  const block = (event: MouseEvent<HTMLButtonElement>) => event.preventDefault();
  return (
    <Tooltip text={reason}>
      <button type={type ?? 'button'} className={face} {...props} aria-disabled="true" aria-describedby={`${id}-reason`} onClick={block}>
        {children}
        <span id={`${id}-reason`} hidden>
          {reason}
        </span>
      </button>
    </Tooltip>
  );
}
