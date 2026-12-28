// The conversation so far. It follows new text down unless the reader has scrolled up.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { ChatMessage } from './ChatMessage.tsx';
import type { Message } from './conversation.ts';
import type { renderAnswer } from './renderAnswer.tsx';

const STICK_DISTANCE = 48;

interface Props {
  locale: Locale;
  messages: Message[];
  ready: boolean;
  waited: number;
  /** Present right after the conversation was cleared. */
  onUndoClear: (() => void) | null;
}

export function ChatLog({ locale, messages, ready, waited, onUndoClear }: Props) {
  const log = useRef<HTMLOListElement>(null);
  const stick = useRef(true);
  const render = useAnswerRenderer(messages.some((message) => message.role === 'assistant' && message.state === 'done'));

  // A question just sent is always brought into view.
  const questions = messages.filter((message) => message.role === 'user').length;
  useLayoutEffect(() => {
    stick.current = true;
  }, [questions]);
  useLayoutEffect(() => {
    if (stick.current) log.current!.scrollTop = log.current!.scrollHeight;
  }, [messages, render, waited]);
  // While the panel is closed the log has no size and cannot scroll, so it catches up once it has one.
  useEffect(() => {
    const element = log.current!;
    const observer = new ResizeObserver(() => {
      if (stick.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <ol
      ref={log}
      className="chat-log"
      aria-label={t(locale, 'chat.log')}
      tabIndex={0}
      onScroll={(event) => {
        const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
        stick.current = scrollHeight - scrollTop - clientHeight < STICK_DISTANCE;
      }}
    >
      {messages.length === 0 && onUndoClear && (
        <li className="chat-cleared">
          <span>{t(locale, 'chat.cleared')}</span>
          <button type="button" className="button" data-testid="chat-undo-new" onClick={onUndoClear}>
            {t(locale, 'chat.undoClear')}
          </button>
        </li>
      )}
      {messages.length === 0 && ready && <li className="hint">{t(locale, 'chat.empty')}</li>}
      {messages.map((message) => (
        <ChatMessage key={message.id} locale={locale} message={message} render={render} waited={waited} />
      ))}
    </ol>
  );
}

/** Fetches the Markdown and math renderer the first time there is a finished answer to show. */
function useAnswerRenderer(needed: boolean): typeof renderAnswer | null {
  const [loaded, setLoaded] = useState<{ render: typeof renderAnswer } | null>(null);
  useEffect(() => {
    if (!needed || loaded) return;
    import('./renderAnswer.tsx').then(
      (module) => setLoaded({ render: module.renderAnswer }),
      (error: unknown) => console.warn('[ml-atlas] cannot load the answer renderer; answers stay as text', error),
    );
  }, [needed, loaded]);
  return loaded?.render ?? null;
}
