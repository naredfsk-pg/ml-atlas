import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import type { SimulationSnapshot } from '../contracts/chat.ts';
import type { Locale } from '../contracts/core.ts';
import { t } from '../i18n/ui.ts';
import { refreshStatus, type PanelStatus } from './api.ts';
import { ChatLog } from './ChatLog.tsx';
import { LONG_WAIT_SECONDS } from './ChatMessage.tsx';
import { Composer } from './Composer.tsx';
import { ContextChips } from './ContextChips.tsx';
import { PanelHeader } from './PanelHeader.tsx';
import { useChat, type AttachableLesson } from './useChat.ts';
import { useElapsedSeconds } from './useElapsedSeconds.ts';
import { useKeepFocusInside } from './useKeepFocusInside.ts';
import { usePanelDialog } from './usePanelDialog.ts';

export interface ChatPanelHandle {
  open(): void;
  toggle(): void;
  /** Opens the panel with these simulation values attached, replacing any attached before. */
  attach(snapshot: SimulationSnapshot): void;
}

interface Props {
  locale: Locale;
  lesson: AttachableLesson | null;
  opener: HTMLButtonElement;
  ref: Ref<ChatPanelHandle>;
}

export function ChatPanel({ locale, lesson, opener, ref }: Props) {
  const chat = useChat(locale, lesson);
  const [status, setStatus] = useState<PanelStatus | null>(null);
  const { dialog, show, close, dialogProps } = usePanelDialog(opener);
  const input = useRef<HTMLTextAreaElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const ready = status?.mode === 'ready';
  const reply = chat.messages.at(-1);
  const waited = useElapsedSeconds(chat.busy && !reply?.text);
  useKeepFocusInside(dialog, () => input.current ?? closeButton.current!);

  const open = (): void => {
    show();
    // Focus must land inside the panel even before there is an input, or keyboard users stay outside it.
    const landing = input.current ?? closeButton.current!;
    landing.focus({ preventScroll: true });
    void refreshStatus().then((next) => {
      const unmoved = document.activeElement === landing;
      flushSync(() => setStatus(next));
      // The input may have just appeared or gone; follow it unless the reader has moved on.
      if (dialog.current!.open && unmoved) (input.current ?? closeButton.current!).focus({ preventScroll: true });
    });
  };
  const focusInput = (): void => input.current?.focus({ preventScroll: true });

  useImperativeHandle(ref, () => ({
    open,
    toggle: () => (dialog.current!.open ? close() : open()),
    attach: (snapshot) => {
      chat.setSnapshot(snapshot);
      open();
    },
  }));

  // Controls that remove themselves hand focus to the question box.
  const thenFocusInput = (change: () => void) => (): void => {
    change();
    focusInput();
  };
  const submit = (): void => {
    if (!ready || chat.busy) return;
    void chat.send();
    focusInput();
  };

  return (
    <dialog {...dialogProps} id="chat-panel" className="chat-panel" data-testid="chat-panel" aria-labelledby="chat-title">
      <PanelHeader
        locale={locale}
        clear={ready ? { enabled: chat.canClear, run: thenFocusInput(chat.clear) } : null}
        closeRef={closeButton}
        onClose={close}
      />

      {status === null ? (
        <p className="chat-status">{t(locale, 'chat.loading')}</p>
      ) : (
        <p
          className={status.mode === 'ready' ? 'chat-status visually-hidden' : 'chat-status'}
          data-testid="chat-status"
          data-mode={status.mode}
          role="status"
        >
          {t(locale, `chat.status.${status.mode}`)}
        </p>
      )}
      {status?.mode === 'ready' && status.external && (
        <p className="chat-external" data-testid="chat-external-notice">
          {t(locale, 'chat.external')}
        </p>
      )}

      {(ready || chat.messages.length > 0) && (
        <ChatLog
          locale={locale}
          messages={chat.messages}
          ready={ready}
          waited={waited}
          onUndoClear={ready && chat.canUndoClear ? thenFocusInput(chat.undoClear) : null}
        />
      )}
      {/* Screen readers hear the change of state, not every streamed word or every second of waiting. */}
      <p className="visually-hidden" role="status">
        {reply?.role === 'assistant' && reply.state === 'done' ? t(locale, 'chat.done') : ''}
        {chat.busy &&
          t(
            locale,
            reply?.text ? 'chat.streaming' : waited < LONG_WAIT_SECONDS ? 'chat.waiting' : 'chat.stillWaiting',
          )}
      </p>

      {chat.notice?.kind === 'error' && (
        <p className="chat-error" data-testid="chat-error" data-code={chat.notice.code} role="alert">
          {t(locale, `chat.error.${chat.notice.code}`)}
        </p>
      )}
      {chat.notice?.kind === 'stopped' && (
        <p className="chat-notice" role="status">
          {t(locale, 'chat.stoppedEmpty')}
        </p>
      )}

      {ready && (
        <>
          <ContextChips
            locale={locale}
            lesson={chat.lesson}
            snapshot={chat.snapshot}
            onAttachLesson={lesson && !chat.lesson ? thenFocusInput(chat.attachLesson) : null}
            onRemoveLesson={thenFocusInput(chat.removeLesson)}
            onRemoveSnapshot={thenFocusInput(() => chat.setSnapshot(null))}
          />
          <Composer
            locale={locale}
            inputRef={input}
            draft={chat.draft}
            placeholder={
              chat.snapshot
                ? t(locale, 'chat.stepPlaceholder', {
                    step: chat.snapshot.stepIndex + 1,
                    count: chat.snapshot.stepCount,
                    name: chat.snapshot.stepName,
                  })
                : undefined
            }
            busy={chat.busy}
            onDraft={chat.setDraft}
            onSubmit={submit}
            onStop={thenFocusInput(chat.stop)}
          />
        </>
      )}
    </dialog>
  );
}
