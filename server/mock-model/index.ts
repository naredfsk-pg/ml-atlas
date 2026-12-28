import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

// Runs with plain `node` (type stripping, no dependencies) so its container needs no node_modules.
export const MOCK_MODES = ['success', 'slow', 'fail-before-stream', 'fail-mid-stream'] as const;
export type MockMode = (typeof MOCK_MODES)[number];

const MAX_BODY_BYTES = 1024 * 1024;

interface Message {
  readonly role: string;
  readonly content: string;
}

export function createMockModel(defaultMode: MockMode = 'success'): Server {
  const stats = { requests: 0, aborted: 0 };
  let lastRequest: unknown = null;

  return createServer((request, response) => {
    void route(request, response).catch(() => response.destroy());
  });

  async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.method === 'GET' && request.url === '/__mock/stats') return sendJson(response, 200, stats);
    if (request.method === 'GET' && request.url === '/__mock/last-request') {
      return sendJson(response, 200, lastRequest);
    }
    if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
      return sendJson(response, 404, { error: 'not found' });
    }

    stats.requests += 1;
    let droppedByMock = false;
    const gone = new AbortController();
    response.on('close', () => {
      gone.abort();
      if (!response.writableEnded && !droppedByMock) stats.aborted += 1;
    });

    lastRequest = await readJson(request);
    const messages = readMessages(lastRequest);
    const question = messages.findLast((message) => message.role === 'user')?.content ?? '';
    const mode = MOCK_MODES.find((candidate) => question.includes(`[mock:${candidate}]`)) ?? defaultMode;
    if (mode === 'fail-before-stream') return sendJson(response, 500, { error: 'mock failure' });

    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    response.flushHeaders();
    const hasSections = messages.some((m) => m.role === 'system' && /^\[S\d+\] /m.test(m.content));
    const script = scriptFor(mode, hasSections);
    for (const [index, content] of script.deltas.entries()) {
      await sleep(index === 0 ? script.firstDelayMs : script.gapMs, undefined, { signal: gone.signal });
      response.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
    }
    if (mode === 'fail-mid-stream') {
      await sleep(script.gapMs, undefined, { signal: gone.signal });
      droppedByMock = true;
      response.destroy();
      return;
    }
    response.end('data: [DONE]\n\n');
  }
}

function scriptFor(mode: MockMode, hasSections: boolean): { deltas: string[]; firstDelayMs: number; gapMs: number } {
  if (mode === 'slow') {
    const deltas = Array.from({ length: 20 }, (_, i) => `ส่วนที่ ${i + 1} `);
    return { deltas, firstDelayMs: 2000, gapMs: 500 };
  }
  if (mode === 'fail-mid-stream') return { deltas: ['Partial ', 'answer '], firstDelayMs: 50, gapMs: 50 };
  // The citation marker is split across deltas on purpose; [S99] is an id that was never sent.
  const deltas = hasSections
    ? ['This is a mock answer based on the library [S', '1]. ', 'คำตอบจำลองจากคลังบทเรียน ', 'Fake citation [S99].']
    : ['Not found in the library. ', 'This mock answer ', 'comes from general knowledge.'];
  return { deltas, firstDelayMs: 50, gapMs: 50 };
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error('request too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function readMessages(body: unknown): Message[] {
  if (typeof body !== 'object' || body === null || !('messages' in body) || !Array.isArray(body.messages)) {
    throw new Error('messages missing');
  }
  return body.messages as Message[];
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

function main(): void {
  const host = process.env.MOCK_HOST || '127.0.0.1';
  const port = Number(process.env.MOCK_PORT || 8788);
  const mode = process.env.MOCK_MODE || 'success';
  if (!isMockMode(mode)) throw new Error(`MOCK_MODE must be one of ${MOCK_MODES.join(', ')}`);

  const server = createMockModel(mode);
  server.on('error', (error: NodeJS.ErrnoException) => {
    console.error(`mock model cannot listen on ${host}:${port} (${error.code})`);
    process.exit(1);
  });
  const shutdown = (): void => {
    server.close(() => process.exit(0));
    server.closeAllConnections();
  };
  server.listen(port, host, () => {
    const address = server.address();
    const actualPort = typeof address === 'object' && address !== null ? address.port : port;
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    // Present only when spawned by scripts/local.mjs: report the port, and never outlive the parent.
    if (process.send) {
      process.once('disconnect', shutdown);
      process.send({ port: actualPort });
    }
    console.log(`mock model listening on ${host}:${actualPort} (mode ${mode})`);
  });
}

function isMockMode(value: string): value is MockMode {
  return (MOCK_MODES as readonly string[]).includes(value);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
