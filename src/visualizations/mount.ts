// Turns the static placeholders of a lesson into widgets as the reader approaches them. Lessons without a
// visualization load nothing beyond this file.
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { visualizations } from './meta.ts';
import { loadWidget } from './registry.ts';

const locale: Locale = document.documentElement.lang === 'en' ? 'en' : 'th';

const observer = new IntersectionObserver(
  (entries) => {
    entries
      .filter((entry) => entry.isIntersecting)
      .forEach((entry) => {
        observer.unobserve(entry.target);
        void mount(entry.target as HTMLElement);
      });
  },
  { rootMargin: '400px 0px' },
);
document.querySelectorAll<HTMLElement>('.viz[data-viz-id]').forEach((placeholder) => observer.observe(placeholder));

async function mount(placeholder: HTMLElement): Promise<void> {
  const meta = visualizations[placeholder.dataset.vizId!]!; // validate() rejects unknown ids at build time
  const image = placeholder.querySelector(':scope > img');
  const container = document.createElement('div');
  container.className = 'viz-widget';

  const fail = (error: unknown): void => {
    console.warn(`[ml-atlas] cannot load visualization "${meta.id}"`, error);
    container.remove();
    if (image) placeholder.append(image);
    const message = document.createElement('p');
    message.className = 'viz-error';
    message.setAttribute('role', 'alert');
    message.textContent = t(locale, 'viz.loadError');
    placeholder.append(message);
    placeholder.dataset.vizState = 'error';
  };

  try {
    const [{ createElement }, { createRoot }, { flushSync }, widget] = await Promise.all([
      import('react'),
      import('react-dom/client'),
      import('react-dom'),
      loadWidget(meta),
    ]);
    const root = createRoot(container, { onUncaughtError: fail });
    image?.remove();
    // Before rendering, which measures the page: with the reserved space still there the widget would count
    // twice for a moment, and scroll anchoring would move the reader by that much.
    placeholder.dataset.vizState = 'ready';
    placeholder.append(container);
    flushSync(() => root.render(createElement(widget.default, { meta, locale })));
  } catch (error) {
    fail(error);
  }
}
