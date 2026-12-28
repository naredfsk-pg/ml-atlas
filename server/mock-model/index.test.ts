import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockModel } from './index.ts';

vi.setConfig({ testTimeout: 30_000 });

let server: Server | undefined;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
});

async function start(): Promise<string> {
  server = createMockModel();
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return `http://127.0.0.1:${typeof address === 'object' ? address?.port : 0}`;
}

const complete = (url: string, question: string, system = 'none', signal?: AbortSignal): Promise<Response> =>
  fetch(`${url}/v1/chat/completions`, {
    method: 'POST',
    headers: { authorization: 'Bearer hidden' },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question },
      ],
    }),
    ...(signal ? { signal } : {}),
  });

const stats = async (url: string): Promise<unknown> => (await fetch(`${url}/__mock/stats`)).json();

describe('mock model', () => {
  it('cites a real and a fake id only when sections were sent', async () => {
    const url = await start();
    const withSections = await (await complete(url, 'q', 'Library sections:\n\n[S1] A > B\ntext')).text();
    expect(withSections).toContain('[S99]');
    expect(withSections.trimEnd().endsWith('data: [DONE]')).toBe(true);
    const without = await (await complete(url, 'q')).text();
    expect(without).toContain('Not found in the library.');
    expect(without).not.toContain('[S');
    expect(await stats(url)).toEqual({ requests: 2, aborted: 0 });
  });

  it('records the last body without headers', async () => {
    const url = await start();
    await (await complete(url, 'q')).text();
    const last = await (await fetch(`${url}/__mock/last-request`)).text();
    expect(last).toContain('"role":"user"');
    expect(last).not.toContain('hidden');
  });

  it('fail-before-stream and fail-mid-stream are not counted as aborted', async () => {
    const url = await start();
    expect((await complete(url, '[mock:fail-before-stream]')).status).toBe(500);
    await expect((await complete(url, '[mock:fail-mid-stream]')).text()).rejects.toThrow();
    expect(await stats(url)).toEqual({ requests: 2, aborted: 0 });
  });

  it('counts a caller that leaves before the end', async () => {
    const url = await start();
    const controller = new AbortController();
    await complete(url, '[mock:slow]', 'none', controller.signal);
    controller.abort();
    await vi.waitFor(async () => expect(await stats(url)).toEqual({ requests: 1, aborted: 1 }));
  });
});
