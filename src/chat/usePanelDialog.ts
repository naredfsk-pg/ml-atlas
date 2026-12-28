// The panel's life as a <dialog>: full screen on small screens, beside the text elsewhere, and in both cases
// without moving the reader or losing focus.
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { keepingPlace } from './keepPlace.ts';

// The same condition as the full-screen rule in chat.css. A short screen leaves a side panel too little
// room to read an answer in.
const FULL_SCREEN = '(max-width: 47.99rem), (max-height: 30rem)';

export function usePanelDialog(opener: HTMLButtonElement) {
  const dialog = useRef<HTMLDialogElement>(null);
  /** The scroll position on either side of the page making room for the panel. */
  const shift = useRef({ before: 0, after: 0 });

  const show = (): void => {
    const panel = dialog.current!;
    if (panel.open) return;
    opener.setAttribute('aria-expanded', 'true');
    // Full screen covers the page, so it is modal there; beside the text it must leave the page usable.
    if (window.matchMedia(FULL_SCREEN).matches) return panel.showModal();
    const before = window.scrollY;
    keepingPlace(() => panel.show());
    shift.current = { before, after: window.scrollY };
  };
  const close = (): void => {
    const panel = dialog.current!;
    if (panel.matches(':modal')) return panel.close();
    const { before, after } = shift.current;
    const unmoved = window.scrollY === after;
    keepingPlace(() => panel.close());
    // Re-wrapping both ways can drift by a line; a reader who has not scrolled gets the exact spot back.
    if (unmoved) window.scrollTo({ top: before, behavior: 'instant' });
  };

  // Turning a phone or resizing the window can cross the line between the two layouts.
  useEffect(() => {
    const query = window.matchMedia(FULL_SCREEN);
    const swap = (): void => {
      const panel = dialog.current!;
      if (!panel.open || panel.matches(':modal') === query.matches) return;
      const focused = document.activeElement as HTMLElement;
      const log = panel.querySelector('.chat-log');
      const scrolled = log?.scrollTop ?? 0;
      keepingPlace(() => panel.close());
      show();
      // Full screen makes the page inert, so focus that was out there stays where the dialog put it.
      if (panel.contains(focused) || !query.matches) {
        (document.activeElement as HTMLElement).blur();
        focused.focus({ preventScroll: true });
      }
      if (log) log.scrollTop = scrolled;
    };
    query.addEventListener('change', swap);
    return () => query.removeEventListener('change', swap);
    // `show` only reads refs and the opener, which never change.
  }, []);

  return {
    dialog,
    show,
    close,
    dialogProps: {
      ref: dialog,
      onClose: (): void => {
        // `close` is reported late; by then the panel may have been opened again in the other layout.
        if (dialog.current!.open) return;
        opener.setAttribute('aria-expanded', 'false');
        opener.focus({ preventScroll: true });
      },
      onKeyDown: (event: KeyboardEvent): void => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      },
    },
  };
}
