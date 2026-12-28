// The question box with Send and Stop.
import type { Ref } from 'react';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';

interface Props {
  locale: Locale;
  inputRef: Ref<HTMLTextAreaElement>;
  draft: string;
  placeholder: string | undefined;
  /** Whether an answer is on its way. */
  busy: boolean;
  onDraft: (draft: string) => void;
  onSubmit: () => void;
  onStop: () => void;
}

export function Composer({ locale, inputRef, draft, placeholder, busy, onDraft, onSubmit, onStop }: Props) {
  return (
    <form
      className="chat-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label htmlFor="chat-question">{t(locale, 'chat.input')}</label>
      <textarea
        ref={inputRef}
        id="chat-question"
        data-testid="chat-input"
        rows={2}
        maxLength={2000}
        value={draft}
        placeholder={placeholder}
        readOnly={busy}
        aria-describedby="chat-input-hint"
        onChange={(event) => onDraft(event.currentTarget.value)}
        onKeyDown={(event) => {
          // isComposing: Enter that only confirms an input-method candidate must not send.
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSubmit();
        }}
      />
      <div className="chat-actions">
        <p id="chat-input-hint" className="hint">
          {t(locale, 'chat.inputHint')}
        </p>
        {/* Stop appears beside Send, never under the pointer, so a double press cannot cancel. */}
        {busy && (
          <button type="button" className="button" data-testid="chat-stop" onClick={onStop}>
            {t(locale, 'chat.stop')}
          </button>
        )}
        <button
          type="submit"
          className="button button--primary"
          data-testid="chat-send"
          disabled={busy || draft.trim() === ''}
        >
          {t(locale, 'chat.send')}
        </button>
      </div>
    </form>
  );
}
