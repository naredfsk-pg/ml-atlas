// A link to a cited section. Another lesson opens in a new tab, because leaving the page would end the
// conversation; a section of the page being read is scrolled to in place.
import type { MouseEvent, ReactNode } from 'react';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';

interface Props {
  locale: Locale;
  url: string;
  children: ReactNode;
  /** A marker inside a sentence, where a written-out notice would break up the text. */
  inline?: boolean;
}

export function SourceLink({ locale, url, children, inline = false }: Props) {
  if (new URL(url, location.href).pathname !== location.pathname) {
    const notice = t(locale, 'chat.newTab');
    return (
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={inline ? notice : undefined}
        aria-label={inline ? `${String(children)} ${notice}` : undefined}
      >
        {children}
        {!inline && <span className="chat-new-tab"> ({notice})</span>}
      </a>
    );
  }
  return (
    <a href={url} onClick={follow}>
      {children}
    </a>
  );
}

function follow(event: MouseEvent<HTMLAnchorElement>): void {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // opens elsewhere
  const link = event.currentTarget;
  const panel = link.closest('dialog');
  // The full-screen panel would hide the section.
  if (panel?.matches(':modal')) panel.close();
  // Without an anchor the browser would reload the page.
  if (link.hash) return;
  event.preventDefault();
  window.scrollTo({ top: 0 });
}
