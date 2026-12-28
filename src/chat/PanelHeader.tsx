import type { Ref } from 'react';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';

interface Props {
  locale: Locale;
  /** Null while the assistant cannot answer: there is then nothing to manage but the panel itself. */
  clear: { enabled: boolean; run: () => void } | null;
  closeRef: Ref<HTMLButtonElement>;
  onClose: () => void;
}

export function PanelHeader({ locale, clear, closeRef, onClose }: Props) {
  return (
    <div className="chat-header">
      <h2 id="chat-title">{t(locale, 'chat.title')}</h2>
      {clear && (
        <button type="button" className="button" data-testid="chat-new" disabled={!clear.enabled} onClick={clear.run}>
          {t(locale, 'chat.new')}
        </button>
      )}
      <button ref={closeRef} type="button" className="button" data-testid="chat-close" onClick={onClose}>
        {t(locale, 'chat.close')}
      </button>
    </div>
  );
}
