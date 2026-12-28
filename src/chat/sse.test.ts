import { expect, it } from 'vitest';
import { createSseDecoder, type SseMessage } from './sse.ts';

const stream = ': keep-alive\n\nevent: delta\ndata: {"text":"สวัสดี 🎯"}\n\nevent: done\r\ndata: {}\r\n\r\n';
const expected: SseMessage[] = [
  { event: 'delta', data: '{"text":"สวัสดี 🎯"}' },
  { event: 'done', data: '{}' },
];

const decodeInChunks = (size: number) => {
  const bytes = new TextEncoder().encode(stream);
  const decode = createSseDecoder();
  const messages: SseMessage[] = [];
  for (let start = 0; start < bytes.length; start += size) messages.push(...decode(bytes.slice(start, start + size)));
  return messages;
};

// Size 1 splits every Thai character, the emoji, each field name and both kinds of blank line.
it.each([1, 2, 3, 5, 7, 4096])('decodes events split into chunks of %i bytes', (size) => {
  expect(decodeInChunks(size)).toEqual(expected);
});

it('holds an event until its blank line arrives', () => {
  const decode = createSseDecoder();
  expect(decode(new TextEncoder().encode('event: delta\ndata: {}\n'))).toEqual([]);
  expect(decode(new TextEncoder().encode('\n'))).toEqual([{ event: 'delta', data: '{}' }]);
});
