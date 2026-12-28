import { useLayoutEffect, type RefObject } from 'react';

/**
 * Keeps keyboard focus in an open panel when an update removes or disables the control that has it, as
 * happens to Stop once an answer ends. Escape would otherwise stop working.
 */
export function useKeepFocusInside(container: RefObject<HTMLDialogElement | null>, fallback: () => HTMLElement): void {
  // Read while rendering: the commit that follows is what takes the focused control away.
  const hadFocus = container.current?.contains(document.activeElement) ?? false;
  useLayoutEffect(() => {
    const panel = container.current!;
    const active = document.activeElement!;
    const stranded = active === document.body || (panel.contains(active) && active.matches(':disabled'));
    if (hadFocus && panel.open && stranded) fallback().focus({ preventScroll: true });
  });
}
