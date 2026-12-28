import { afterEach, expect, it, vi } from 'vitest';
import type { ChatRequest } from '../contracts/chat.ts';
import { requestStatus, streamChat, refreshStatus } from './api.ts';

const request: ChatRequest = { question: 'q', locale: 'en', history: [], lessonId: null, snapshot: null };
const respond = (body: string, status = 200) => vi.stubGlobal('fetch', async () => new Response(body, { status }));
const ask = (onDelta: (text: string) => void = () => {}) =>
  streamChat(request, new AbortController().signal, onDelta);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('collects deltas and returns the sources on done, dropping unsafe source URLs', async () => {
  const sources = [
    { id: 'S1', url: '/en/lessons/a/' },
    { id: 'S2', url: 'javascript:alert(1)' },
    { id: 'S3', url: '//example.com/' },
    // Browsers read a backslash as a slash and drop tabs and line breaks, so these leave the site too.
    { id: 'S4', url: '/\\example.com/' },
    { id: 'S5', url: '/\t/example.com/' },
  ];
  respond(
    `event: delta\ndata: {"text":"a"}\n\nevent: delta\ndata: {"text":"b"}\n\n` +
      `event: sources\ndata: ${JSON.stringify({ sources })}\n\nevent: done\ndata: {}\n\n`,
  );
  const deltas: string[] = [];
  expect(await ask((text) => deltas.push(text))).toEqual({ ok: true, sources: [sources[0]] });
  expect(deltas).toEqual(['a', 'b']);
});

it.each([
  ['an error event', 'event: error\ndata: {"code":"upstream_error"}\n\n', 200, 'upstream_error'],
  ['an HTTP error body', '{"error":{"code":"upstream_timeout"}}', 504, 'upstream_timeout'],
  ['an HTTP error without a code', '<html>bad gateway</html>', 502, 'network'],
  ['a stream that ends early', 'event: delta\ndata: {"text":"a"}\n\n', 200, 'network'],
  ['a payload that is not JSON', 'event: delta\ndata: oops\n\n', 200, 'network'],
])('reports %s', async (_name, body, status, code) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  respond(body, status);
  expect(await ask()).toEqual({ ok: false, code });
});

it('rejects instead of reporting a failure when the reader aborted', async () => {
  vi.stubGlobal('fetch', async () => {
    throw new DOMException('aborted', 'AbortError');
  });
  const controller = new AbortController();
  controller.abort();
  await expect(streamChat(request, controller.signal, () => {})).rejects.toThrow('aborted');
});

it.each([
  ['{"mode":"off"}', { mode: 'off' }],
  ['{"mode":"ready","external":true}', { mode: 'ready', external: true }],
  ['{"mode":"ready"}', { mode: 'unreachable' }],
  ['<html></html>', { mode: 'unreachable' }],
])('reads status %s', async (body, expected) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  respond(body);
  expect(await requestStatus()).toEqual(expected);
});

it('never applies or returns the answer of a status request that a later one overtook', async () => {
  const replies: ((response: Response) => void)[] = [];
  vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => replies.push(resolve)));
  const html = { dataset: {} as Record<string, string> };
  vi.stubGlobal('document', { documentElement: html });
  vi.stubGlobal('window', { scrollY: 0 });
  const json = (body: object) => new Response(JSON.stringify(body));

  // The older request answers first, before anything is known: it waits for the newer one.
  const first = refreshStatus();
  const second = refreshStatus();
  replies[0]!(json({ mode: 'off' }));
  replies[1]!(json({ mode: 'ready', external: false }));
  expect(await first).toEqual({ mode: 'ready', external: false });
  expect(await second).toEqual({ mode: 'ready', external: false });

  // The older request answers last: it gets what is known and leaves the page alone.
  const slow = refreshStatus();
  const fast = refreshStatus();
  replies[3]!(json({ mode: 'unconfigured' }));
  await fast;
  replies[2]!(json({ mode: 'off' }));
  expect(await slow).toEqual({ mode: 'unconfigured' });
  expect(html.dataset['chat']).toBe('unconfigured');
});
