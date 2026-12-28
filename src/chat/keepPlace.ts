/** Shrinking or restoring the page re-wraps its text, so this holds the line being read where it was. */
export function keepingPlace(change: () => void): void {
  if (window.scrollY === 0) return change();
  const top = document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;
  const blocks = [
    ...document.querySelectorAll<HTMLElement>('main :is(h1, h2, h3, h4, p, li, pre, .scroll-box, .viz, form)'),
  ];
  const reading =
    blocks.find((block) => {
      const box = block.getBoundingClientRect();
      return box.height > 0 && box.top >= top && box.top < window.innerHeight;
    }) ?? blocks.findLast((block) => block.getBoundingClientRect().top < top);
  if (!reading) return change();

  const before = reading.getBoundingClientRect().top;
  const root = document.documentElement;
  // The browser's own scroll anchoring would otherwise correct the same shift a second time.
  root.style.overflowAnchor = 'none';
  change();
  window.scrollBy({ top: reading.getBoundingClientRect().top - before, behavior: 'instant' });
  root.style.overflowAnchor = '';
}
