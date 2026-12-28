// The conversation and what is attached to the next question. Lives as long as the page.
import { useRef, useState } from 'react';
import type { SimulationSnapshot } from '../contracts/chat.ts';
import type { Locale } from '../contracts/core.ts';
import { streamChat, type ChatFailure, type ChatOutcome } from './api.ts';
import { historyOf, interrupted, type Message } from './conversation.ts';

export interface AttachableLesson {
  id: string;
  title: string;
}

/** Feedback that has no answer bubble of its own. */
export type Notice = { kind: 'error'; code: ChatFailure } | { kind: 'stopped' } | null;

/** What "clear chat" took away, kept until the next question so that it can be put back. */
interface Cleared {
  messages: Message[];
  draft: string;
  snapshot: SimulationSnapshot | null;
  lessonAttached: boolean;
}

interface Pending {
  controller: AbortController;
  replyId: number;
  question: string;
}

export function useChat(locale: Locale, lesson: AttachableLesson | null) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [lessonAttached, setLessonAttached] = useState(true);
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [cleared, setCleared] = useState<Cleared | null>(null);
  const pending = useRef<Pending | null>(null);
  const nextId = useRef(0);

  const send = async (): Promise<void> => {
    const question = draft.trim();
    if (!question || pending.current) return;
    const userId = nextId.current++;
    const replyId = nextId.current++;
    const controller = new AbortController();
    pending.current = { controller, replyId, question };
    setBusy(true);
    setNotice(null);
    setCleared(null);
    setDraft('');
    setMessages((current) => [
      ...current,
      { id: userId, role: 'user', text: question, state: 'done' },
      { id: replyId, role: 'assistant', text: '', state: 'streaming' },
    ]);

    let outcome: ChatOutcome;
    try {
      outcome = await streamChat(
        {
          question,
          locale,
          history: historyOf(messages),
          lessonId: lessonAttached && lesson ? lesson.id : null,
          snapshot,
        },
        controller.signal,
        (text) => update(replyId, (message) => ({ ...message, text: message.text + text })),
      );
    } catch (error) {
      if (controller.signal.aborted) return; // stop() and clear() have already updated the screen
      throw error;
    }
    if (pending.current?.controller !== controller) return;
    takePending();
    if (outcome.ok) {
      const { sources } = outcome;
      update(replyId, (message) => ({ ...message, state: 'done', sources }));
      return;
    }
    interrupt(replyId, 'error');
    setDraft(question);
    setNotice({ kind: 'error', code: outcome.code });
  };

  const stop = (): void => {
    const current = takePending();
    if (!current) return;
    current.controller.abort();
    if (!messages.find((message) => message.id === current.replyId)?.text) setNotice({ kind: 'stopped' });
    interrupt(current.replyId, 'stopped');
    setDraft(current.question);
  };

  const clear = (): void => {
    const current = takePending();
    current?.controller.abort();
    const kept = current ? interrupted(messages, current.replyId, 'stopped') : messages;
    setCleared({
      // Clearing only a draft typed after the last clear must not lose the conversation behind it.
      messages: kept.length > 0 ? kept : (cleared?.messages ?? []),
      draft: current ? current.question : draft,
      snapshot,
      lessonAttached,
    });
    setMessages([]);
    setDraft('');
    setNotice(null);
    setSnapshot(null);
    setLessonAttached(true);
  };

  const undoClear = (): void => {
    if (!cleared) return;
    setMessages(cleared.messages);
    // What the reader typed, attached or removed since clearing stays.
    setDraft((typed) => typed || cleared.draft);
    setSnapshot((attached) => attached ?? cleared.snapshot);
    setLessonAttached((attached) => attached && cleared.lessonAttached);
    setCleared(null);
  };

  const takePending = (): Pending | null => {
    const current = pending.current;
    pending.current = null;
    setBusy(false);
    return current;
  };

  const update = (id: number, change: (message: Message) => Message) =>
    setMessages((current) => current.map((message) => (message.id === id ? change(message) : message)));

  const interrupt = (id: number, state: 'stopped' | 'error') =>
    setMessages((current) => interrupted(current, id, state));

  return {
    messages,
    draft,
    setDraft,
    busy,
    notice,
    lesson: lessonAttached ? lesson : null,
    removeLesson: () => setLessonAttached(false),
    attachLesson: () => setLessonAttached(true),
    snapshot,
    setSnapshot,
    send,
    stop,
    canClear: messages.length > 0 || draft !== '' || snapshot !== null || (lesson !== null && !lessonAttached),
    clear,
    canUndoClear: cleared !== null,
    undoClear,
  };
}
