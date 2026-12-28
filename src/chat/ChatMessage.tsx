import { useMemo } from 'react';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { contentOf, segmentsOf, type Message } from './conversation.ts';
import type { renderAnswer } from './renderAnswer.tsx';
import { SourceLink } from './SourceLink.tsx';

/** How long the first words may take before the wait is spelled out, with the way out of it. */
export const LONG_WAIT_SECONDS = 5;

interface Props {
  locale: Locale;
  message: Message;
  /** Null until the renderer has been fetched. */
  render: typeof renderAnswer | null;
  /** Seconds spent so far on an answer that has no words yet. */
  waited: number;
}

export function ChatMessage({ locale, message, render, waited }: Props) {
  const { role, state, sources, text } = message;
  // Only a finished answer is formatted: half a table or equation would jump about while it streams.
  const rich = useMemo(() => {
    if (!render || role !== 'assistant' || state !== 'done') return null;
    try {
      return render(text, sources ?? [], locale);
    } catch (error) {
      console.warn('[ml-atlas] cannot format this answer; showing it as text', error);
      return null;
    }
  }, [render, role, state, text, sources, locale]);

  const progress = (): string => {
    if (state === 'stopped') return t(locale, 'chat.stopped');
    if (state === 'error') return t(locale, 'chat.failed');
    if (text) return t(locale, 'chat.streaming');
    return waited < LONG_WAIT_SECONDS
      ? t(locale, 'chat.waiting')
      : t(locale, 'chat.waitingLong', { seconds: waited });
  };

  return (
    <li className="chat-message" data-testid="chat-message" data-role={role} data-state={state}>
      <p className="chat-author">{t(locale, role === 'user' ? 'chat.you' : 'chat.assistant')}</p>
      {state === 'done' && contentOf(message).trim() === '' ? (
        <p className="chat-text">{t(locale, 'chat.emptyAnswer')}</p>
      ) : rich ? (
        <div className="chat-answer">{rich}</div>
      ) : (
        <p className="chat-text">
          {segmentsOf(message).map((segment, index) =>
            segment.kind === 'text' ? (
              segment.text
            ) : (
              <SourceLink key={index} locale={locale} url={segment.url} inline>
                {segment.text}
              </SourceLink>
            ),
          )}
        </p>
      )}
      {state !== 'done' && <p className="chat-state">{progress()}</p>}
      {sources &&
        (sources.length === 0 ? (
          <p className="chat-no-sources" data-testid="chat-no-sources">
            {t(locale, 'chat.noSources')}
          </p>
        ) : (
          <div className="chat-sources" data-testid="chat-sources">
            <p>{t(locale, 'chat.sources')}</p>
            <ul>
              {sources.map((source) => (
                <li key={source.id} data-testid="chat-source">
                  <SourceLink locale={locale} url={source.url}>
                    [{source.id}] {source.title}
                    {source.heading === source.title ? '' : `: ${source.heading}`}
                  </SourceLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </li>
  );
}
