// Marks the current section in the contents list and names it on the compact toggle of narrow screens.
import { watchSection } from './current-section.ts';

const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-testid="toc"] a')];
const label = document.querySelector<HTMLElement>('[data-toc-current]');

watchSection((anchor) => {
  let name = '';
  links.forEach((link) => {
    if (link.hash === `#${anchor}`) {
      link.setAttribute('aria-current', 'location');
      name = link.textContent.trim();
    } else {
      link.removeAttribute('aria-current');
    }
  });
  if (label) label.textContent = name;
});
