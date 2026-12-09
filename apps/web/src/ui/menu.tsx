import * as MenuPrimitive from '@radix-ui/react-dropdown-menu';
import type { ComponentProps } from 'react';
import { cn } from './cn';

/**
 * A dropdown menu over `@radix-ui/react-dropdown-menu`. Radix brings arrow keys and typeahead, focus into the menu and
 * back out, Escape and click outside, collision with the viewport edge, a portal and real `role="menu"` semantics.
 */
export const Menu = MenuPrimitive.Root;
export const MenuTrigger = MenuPrimitive.Trigger;
export const MenuPortal = MenuPrimitive.Portal;

export function MenuContent({ className, sideOffset = 4, collisionPadding = 4, ...props }: ComponentProps<typeof MenuPrimitive.Content>) {
  return (
    <MenuPortal>
      <MenuPrimitive.Content
        sideOffset={sideOffset}
        collisionPadding={collisionPadding}
        className={cn(
          'z-50 min-w-48 overflow-x-hidden overflow-y-auto p-1',
          'max-h-(--radix-dropdown-menu-content-available-height) origin-(--radix-dropdown-menu-content-transform-origin)',
          'rounded-surface border border-line-strong bg-raised text-ink shadow-float',
          className,
        )}
        {...props}
      />
    </MenuPortal>
  );
}

export interface MenuItemProps extends ComponentProps<typeof MenuPrimitive.Item> {
  tone?: 'default' | 'critical';
}

/**
 * A disabled item stays hoverable (no `pointer-events: none`): the reason it is disabled usually lives in its
 * `title`, and a tooltip that cannot appear explains nothing.
 */
export function MenuItem({ className, tone = 'default', ...props }: MenuItemProps) {
  return (
    <MenuPrimitive.Item
      className={cn(
        'relative flex cursor-default items-center gap-4 rounded-control px-2.5 py-1.5 text-sm outline-none select-none',
        'data-highlighted:bg-accent/15 data-disabled:opacity-45',
        tone === 'critical' && 'text-critical',
        className,
      )}
      {...props}
    />
  );
}
