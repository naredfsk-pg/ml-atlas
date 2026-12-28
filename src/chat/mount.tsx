// Entry of the lazily loaded chat chunk.
import { createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { Locale } from '../contracts/core.ts';
import { ChatPanel, type ChatPanelHandle } from './ChatPanel.tsx';
import type { AttachableLesson } from './useChat.ts';

export type { ChatPanelHandle };

export function mountChatPanel(
  locale: Locale,
  lesson: AttachableLesson | null,
  opener: HTMLButtonElement,
): ChatPanelHandle {
  const container = document.body.appendChild(document.createElement('div'));
  const handle = createRef<ChatPanelHandle>();
  flushSync(() =>
    createRoot(container).render(<ChatPanel locale={locale} lesson={lesson} opener={opener} ref={handle} />),
  );
  if (!handle.current) throw new Error('the chat panel did not render');
  return handle.current;
}
