// The only place the chosen language is saved: opening a /th/ or /en/ URL never writes it.
import { currentSection } from './current-section.ts';

document.querySelectorAll<HTMLAnchorElement>('a[data-lang]').forEach((link) => {
  const fill = (): void => {
    const carry = link.parentElement?.dataset.carry;
    // On a lesson the URL's anchor can be far behind the reader, so the section on screen is carried.
    const section = carry === 'hash' ? currentSection() : null;
    const suffix = carry === 'search-hash' ? location.search + location.hash : section ? `#${section}` : '';
    link.href = `${link.dataset.base}${suffix}`;
  };
  // A middle click or "open in new tab" never raises `click`, so the address is made ready beforehand.
  link.addEventListener('pointerdown', fill);
  link.addEventListener('contextmenu', fill);
  link.addEventListener('focus', fill);
  link.addEventListener('click', () => {
    try {
      localStorage.setItem('ml-atlas:locale', link.dataset.lang ?? '');
    } catch (error) {
      console.warn('[ml-atlas] cannot save the language choice', error);
    }
    fill();
  });
});
