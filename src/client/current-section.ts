// The h2/h3 the reader is in, shared by the contents list, the saved position and the language switch.

/** The anchor of the last section heading scrolled past; null above the first one or outside a lesson. */
export function currentSection(): string | null {
  const headings = [...document.querySelectorAll<HTMLElement>('.prose :is(h2, h3)[id]')];
  // At the very end a last, short section can never reach the top, so anything on screen counts.
  const atEnd =
    window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const passed = headings.filter((heading) => {
    // A followed anchor lands `scroll-margin-top` below the top, clear of whatever is pinned there.
    const line = atEnd ? window.innerHeight : parseFloat(getComputedStyle(heading).scrollMarginTop) + 8;
    return heading.getBoundingClientRect().top < line;
  });
  return passed.at(-1)?.id ?? null;
}

/**
 * Calls back with the section at start and again every time scrolling or resizing moves to another one.
 * The returned function reports a move that is still waiting for its frame.
 */
export function watchSection(onChange: (anchor: string | null, initial: boolean) => void): () => void {
  let shown = currentSection();
  let queued = false;
  const check = (): void => {
    queued = false;
    const anchor = currentSection();
    if (anchor === shown) return;
    shown = anchor;
    onChange(anchor, false);
  };
  const schedule = (): void => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(check);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  onChange(shown, true);
  return check;
}
