import { useLayoutEffect, type RefObject } from 'react';

/**
 * A focused button that becomes disabled would drop keyboard focus to the page. Move it to the button
 * named by `data-focus-fallback` (a test id) instead.
 */
export function useKeepFocus(container: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLButtonElement) || !active.disabled || !container.current?.contains(active)) return;
    container.current
      .querySelector<HTMLButtonElement>(`[data-testid="${active.dataset.focusFallback}"]`)
      ?.focus({ preventScroll: true });
  });
}
