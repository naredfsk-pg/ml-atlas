import { expect, it } from 'vitest';
import type { ChatSource } from '../contracts/chat.ts';
import { historyOf, segmentsOf, type Message, interrupted } from './conversation.ts';

const source: ChatSource = { id: 'S1', lessonId: 'a', anchor: null, title: 'A', heading: 'A', url: '/en/lessons/a/' };

const round = (n: number, state: Message['state'] = 'done'): Message[] => [
  { id: n * 2, role: 'user', text: `q${n}`, state: 'done' },
  { id: n * 2 + 1, role: 'assistant', text: `a${n}`, state },
];

it('keeps only finished rounds, at most the latest 8 messages', () => {
  const messages = [1, 2, 3, 4, 5, 6].flatMap((n) => round(n));
  messages.push(...round(7, 'stopped'), ...round(8, 'error'));
  expect(historyOf(messages).map((turn) => turn.content)).toEqual(['q3', 'a3', 'q4', 'a4', 'q5', 'a5', 'q6', 'a6']);
});

it('cuts long content to 4000 characters', () => {
  const [question, answer] = round(1);
  expect(historyOf([question!, { ...answer!, text: 'x'.repeat(5000) }])[1]?.content).toHaveLength(4000);
});

it('links known markers and removes invented ones', () => {
  expect(segmentsOf({ text: 'See [S1] and [S99].', sources: [source] })).toEqual([
    { kind: 'text', text: 'See' },
    { kind: 'text', text: ' ' },
    { kind: 'source', text: '[S1]', url: '/en/lessons/a/' },
    { kind: 'text', text: ' and' },
    { kind: 'text', text: '.' },
  ]);
});

it('leaves the text alone while the sources are unknown', () => {
  expect(segmentsOf({ text: 'See [S1]' })).toEqual([{ kind: 'text', text: 'See [S1]' }]);
});

it('leaves out a round whose answer has nothing in it, before counting the latest 8', () => {
  const round = (id: number, text: string): Message[] => [
    { id: id * 2, role: 'user', text: `q${id}`, state: 'done' },
    { id: id * 2 + 1, role: 'assistant', text, state: 'done', sources: [] },
  ];
  const messages = [...[1, 2, 3, 4].flatMap((id) => round(id, `a${id}`)), ...round(5, ' [S99]'), ...round(6, '')];
  expect(historyOf(messages).map((turn) => turn.content)).toEqual(['q1', 'a1', 'q2', 'a2', 'q3', 'a3', 'q4', 'a4']);
});

it('takes an unanswered question out with its empty reply and keeps a partial one', () => {
  const messages: Message[] = [
    { id: 0, role: 'user', text: 'q', state: 'done' },
    { id: 1, role: 'assistant', text: '', state: 'streaming' },
  ];
  expect(interrupted(messages, 1, 'stopped')).toEqual([]);
  expect(interrupted([messages[0]!, { ...messages[1]!, text: 'half' }], 1, 'error')[1]).toMatchObject({ state: 'error' });
});
