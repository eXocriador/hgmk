import * as DialogPrimitive from '@radix-ui/react-dialog';
import type { ReactNode } from 'react';
import { Button } from './button';
import { cn } from './cn';

/**
 * "Are you sure?" over `@radix-ui/react-dialog`. Radix brings the focus trap, focus return, Escape, click outside,
 * scroll lock, portal, `aria-modal` and the title and description wiring. Closing it any way other than the confirming
 * button (Escape, click outside, Cancel) is a cancel. Focus starts on the confirming button.
 */
export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  text: ReactNode;
  confirmLabel: ReactNode;
  cancelLabel: ReactNode;
  /** Paint the confirming button as destructive. */
  danger?: boolean;
  onConfirm(): void;
  onCancel(): void;
}

export function ConfirmDialog({ open, title, text, confirmLabel, cancelLabel, danger = false, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => (next ? undefined : onCancel())}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim" />
        <DialogPrimitive.Content
          className={cn(
            'fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 sm:max-w-md',
            'rounded-surface border border-line-strong bg-raised p-5 text-ink shadow-modal',
            'focus-visible:outline-none',
          )}
        >
          <div className="grid gap-1.5">
            <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="text-sm text-ink-secondary">{text}</DialogPrimitive.Description>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={onCancel}>{cancelLabel}</Button>
            {/* Focus moves into a dialog on open anyway; it lands on the action the dialog asks about. */}
            {/* oxlint-disable-next-line jsx-a11y/no-autofocus */}
            <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} autoFocus>
              {confirmLabel}
            </Button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
