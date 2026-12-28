import type { ChatSource, ChatTurn } from '../contracts/chat.ts';

export interface Message {
  id: number;
  role: ChatTurn['role'];
  text: string;
  state: 'streaming' | 'done' | 'stopped' | 'error';
  sources?: ChatSource[];
}

export type Segment = { kind: 'text'; text: string } | { kind: 'source'; text: string; url: string };

const HISTORY_LIMIT = 8;
const CONTENT_LIMIT = 4000;

/**
 * What an unfinished answer leaves behind. A partial one stays on screen; one with no words takes its
 * question out too, because that question goes back into the box.
 */
export function interrupted(messages: readonly Message[], replyId: number, state: 'stopped' | 'error'): Message[] {
  const at = messages.findIndex((message) => message.id === replyId);
  if (at < 0) return [...messages];
  if (!messages[at]!.text) return messages.filter((_, index) => index !== at && index !== at - 1);
  return messages.map((message, index) => (index === at ? { ...message, state } : message));
}

/**
 * Only finished rounds are context: a stopped or failed answer drops its question too, and so does an
 * answer with nothing left in it, which the service would reject along with every later question.
 */
export function historyOf(messages: readonly Message[]): ChatTurn[] {
  return messages
    .flatMap((message, index) => {
      const question = messages[index - 1];
      if (message.role !== 'assistant' || message.state !== 'done' || !question) return [];
      const turns = [question, message].map((turn) => ({ role: turn.role, content: contentOf(turn) }));
      return turns.every((turn) => turn.content.trim() !== '') ? turns : [];
    })
    .slice(-HISTORY_LIMIT);
}

/** The words the reader sees, as far as the service accepts them. */
export const contentOf = (message: Pick<Message, 'text' | 'sources'>): string =>
  segmentsOf(message)
    .map((segment) => segment.text)
    .join('')
    .slice(0, CONTENT_LIMIT);

/** Once the sources are known, `[S<n>]` becomes a link and markers without a source are removed. */
export function segmentsOf({ text, sources }: Pick<Message, 'text' | 'sources'>): Segment[] {
  if (!sources) return [{ kind: 'text', text }];
  return text.split(/([ \t]*\[S\d+\])/).flatMap((part): Segment[] => {
    const marker = /^([ \t]*)\[(S\d+)\]$/.exec(part);
    if (!marker) return part ? [{ kind: 'text', text: part }] : [];
    const source = sources.find((candidate) => candidate.id === marker[2]);
    if (!source) return [];
    return [
      { kind: 'text', text: marker[1] ?? '' },
      { kind: 'source', text: `[${source.id}]`, url: source.url },
    ];
  });
}
