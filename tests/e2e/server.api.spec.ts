// HTTP behaviour of the no-Docker server (contract sections 2, 7 and 8).
import { request as httpRequest } from 'node:http';
import { expect, test } from '@playwright/test';
import { LOCALES } from '../../src/contracts/core.ts';
import { CHAT_URL, READ_URL } from './env.ts';

test('AC-02 directories without a trailing slash redirect relatively and keep the query', async ({ request }) => {
  const cases = [
    ['/th', '/th/'],
    ['/en/learn/llm', '/en/learn/llm/'],
    ['/th/lessons/attention?x=1', '/th/lessons/attention/?x=1'],
    ['/en/search?q=ATTN', '/en/search/?q=ATTN'],
  ] as const;
  for (const [from, to] of cases) {
    const response = await request.get(from, { maxRedirects: 0 });
    expect(response.status(), from).toBe(301);
    const location = response.headers()['location'] ?? '';
    expect(location, 'Location must be relative').not.toMatch(/^([a-z]+:)?\/\//i);
    const target = new URL(location, `${READ_URL}${from}`);
    expect(`${target.pathname}${target.search}`).toBe(to);
  }
});

test('AC-02 a missing page under a locale is a 404 with that locale not-found page', async ({ request }) => {
  for (const locale of LOCALES) {
    const response = await request.get(`/${locale}/lessons/no-such-lesson/`);
    expect(response.status()).toBe(404);
    const html = await response.text();
    expect(html).toContain('data-testid="not-found"');
    expect(html).toContain(`lang="${locale}"`);
  }
});

test('AC-02 encoded traversal and malformed URLs do not leak files or stop the server', async ({ request }) => {
  // Sent with node:http because fetch-style clients normalise dot segments before sending.
  for (const path of ['/..%2fpackage.json', '/th/..%2f..%2fpackage.json', '/%2e%2e/%2e%2e/package.json', '/../package.json', '/%E0%A4%A']) {
    const { status, body } = await rawGet(path);
    expect([400, 403, 404], path).toContain(status);
    expect(body, path).not.toContain('"devDependencies"');
  }
  expect((await request.get('/th/')).status()).toBe(200);
});

test('AC-13 the chat index is not downloadable from the web server in either mode', async ({ request }) => {
  for (const origin of [READ_URL, CHAT_URL]) {
    for (const path of ['/chat-index.json', '/dist-chat/chat-index.json']) {
      expect((await request.get(`${origin}${path}`)).status(), `${origin}${path}`).toBe(404);
    }
  }
});

test('AC-03 the public search index lists published lessons only', async ({ request }) => {
  const response = await request.get('/search-index.json');
  expect(response.status()).toBe(200);
  const index = (await response.json()) as { version: number; lessons: { id: string }[] };
  expect(index.version).toBe(1);
  expect(index.lessons.map((lesson) => lesson.id).sort()).toEqual(['attention', 'dot-product', 'transformer']);
});

function rawGet(path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest({ host: '127.0.0.1', port: new URL(READ_URL).port, path, timeout: 5_000 }, (incoming) => {
      let body = '';
      incoming.setEncoding('utf8');
      incoming.on('data', (chunk: string) => (body += chunk));
      incoming.on('end', () => resolve({ status: incoming.statusCode ?? 0, body }));
    });
    outgoing.on('timeout', () => outgoing.destroy(new Error(`timeout for ${path}`)));
    outgoing.on('error', reject);
    outgoing.end();
  });
}
