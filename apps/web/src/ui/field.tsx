import { cva, type VariantProps } from 'class-variance-authority';
import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from './cn';

/** A text input. It sits in a well (`bg-sunken`). */
export const inputVariants = cva(
  [
    'w-full min-w-0 rounded-control border border-line bg-sunken px-3 text-ink',
    'placeholder:text-ink-muted',
    'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus',
    'disabled:cursor-not-allowed disabled:opacity-45',
    'aria-invalid:border-critical',
  ],
  {
    variants: {
      size: {
        sm: 'h-8 text-sm',
        md: 'h-10 text-sm',
      },
    },
    defaultVariants: { size: 'md' },
  },
);

export interface InputProps extends Omit<ComponentProps<'input'>, 'size'>, VariantProps<typeof inputVariants> {}

export function Input({ className, size, ...props }: InputProps) {
  return <input className={cn(inputVariants({ size }), className)} {...props} />;
}

export interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

export interface FieldProps {
  label: ReactNode;
  /** Help under the control. Replaced by `error` while there is one. */
  hint?: ReactNode;
  error?: ReactNode;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * Label, control and the line under it. The control comes from a render function because the wiring is the point:
 * the label's `for`, the note's id in `aria-describedby`, `aria-invalid` while an error shows.
 */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={cn('grid gap-1.5', className)}>
      <label htmlFor={id} className="text-sm text-ink-secondary">
        {label}
      </label>
      {children({
        id,
        ...(note ? { 'aria-describedby': noteId } : {}),
        ...(error ? { 'aria-invalid': true as const } : {}),
      })}
      {note && (
        <p id={noteId} className={cn('text-sm', error ? 'text-critical' : 'text-ink-tertiary')}>
          {note}
        </p>
      )}
    </div>
  );
}
