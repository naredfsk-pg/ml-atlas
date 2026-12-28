import type { ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import type { FastifyError, FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type {
  ChatErrorBody,
  ChatErrorCode,
  ChatRequest,
  ChatSection,
  ChatSource,
  ChatStatus,
  ChatStreamEvent,
} from '../../src/contracts/chat.ts';
import { LOCALES } from '../../src/contracts/core.ts';
import { createMarkerStream } from './citations.ts';
import { readConfig } from './config.ts';
import type { Upstream } from './config.ts';
import { buildMessages, streamCompletion, UpstreamError } from './model-client.ts';
import { loadLibrary } from './retrieve.ts';
import type { Library } from './retrieve.ts';

export const BODY_LIMIT_BYTES = 128 * 1024;
const HOST_HEADER = /^(\[[^\]]*\]|[^:]*)(?::\d+)?$/; // captures the name without the port

// The only fields that may be logged: no question, answer, header, key or upstream detail.
export interface LogEntry {
  readonly method: string;
  readonly path: string;
  readonly status: number;
  readonly durationMs: number;
  readonly code?: ChatErrorCode | 'cancelled';
}

export interface AppOptions {
  readonly library: Library;
  readonly upstream: Upstream | null;
  readonly allowedHosts: ReadonlySet<string> | null;
  readonly log: (entry: LogEntry) => void;
}

const shortText = z.string().max(100);
const snapshotEntries = z.array(z.strictObject({ label: shortText, value: z.string().max(50) })).max(20);
const requestSchema = z.strictObject({
  question: z.string().trim().min(1).max(2000),
  locale: z.enum(LOCALES),
  history: z
    .array(z.strictObject({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(4000) }))
    .max(8),
  lessonId: shortText.nullable(),
  snapshot: z
    .strictObject({
      vizId: shortText,
      stepIndex: z.number().int().nonnegative(),
      stepCount: z.number().int().nonnegative(),
      stepName: shortText,
      inputs: snapshotEntries,
      values: snapshotEntries,
    })
    .nullable(),
});

const HTTP_STATUS: Record<ChatErrorCode, number> = {
  invalid_request: 400,
  payload_too_large: 413,
  chat_off: 503,
  chat_unconfigured: 503,
  upstream_error: 502,
  upstream_timeout: 504,
  internal: 500,
};

export function buildApp({ library, upstream, allowedHosts, log }: AppOptions): FastifyInstance {
  // forceCloseConnections lets shutdown cut open answer streams, which also cancels upstream.
  const app = Fastify({ bodyLimit: BODY_LIMIT_BYTES, forceCloseConnections: true, requestTimeout: 30_000 });
  const errorCodes = new WeakMap<ServerResponse, ChatErrorCode>();

  // JSON only: a cross-site page cannot send it without a preflight, which this service never grants.
  app.removeContentTypeParser('text/plain');

  app.addHook('onRequest', async (request, reply) => {
    const startedAt = performance.now();
    const response = reply.raw;
    response.once('close', () => {
      const code = response.writableFinished ? errorCodes.get(response) : 'cancelled';
      log({
        method: request.method,
        path: request.url.split('?', 1)[0] ?? '',
        status: response.headersSent ? response.statusCode : 499, // 499: caller left before any reply
        durationMs: Math.round(performance.now() - startedAt),
        ...(code === undefined ? {} : { code }),
      });
    });
  });

  // A rebound DNS name would make a foreign page same-origin with this service; its Host gives it away.
  if (allowedHosts !== null) {
    app.addHook('onRequest', async (request, reply) => {
      const name = HOST_HEADER.exec(request.headers.host ?? '')?.[1]?.toLowerCase() ?? '';
      if (!allowedHosts.has(name)) return sendError(reply, 'invalid_request', 403);
    });
  }

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE') return sendError(reply, 'payload_too_large');
    const status = error.statusCode ?? 500;
    return sendError(reply, status >= 400 && status < 500 ? 'invalid_request' : 'internal');
  });
  app.setNotFoundHandler((_request, reply) => sendError(reply, 'invalid_request', 404));

  app.get('/api/chat/status', async (_request, reply) => {
    const status: ChatStatus =
      upstream === null ? { mode: 'unconfigured' } : { mode: 'ready', external: upstream.external };
    return reply.header('cache-control', 'no-store').send(status);
  });

  app.post('/api/chat', async (request, reply) => {
    if (upstream === null) return sendError(reply, 'chat_unconfigured');
    const parsed = requestSchema.safeParse(request.body);
    if (!parsed.success || (parsed.data.lessonId !== null && !library.hasLesson(parsed.data.lessonId))) {
      return sendError(reply, 'invalid_request');
    }
    return answer(reply, upstream, parsed.data);
  });

  return app;

  async function answer(reply: FastifyReply, target: Upstream, chat: ChatRequest): Promise<FastifyReply> {
    const response = reply.raw;
    const cancel = new AbortController();
    // Watch the response, not the request: the request emits close as soon as its body is read.
    response.on('close', () => {
      if (!response.writableFinished) cancel.abort();
    });
    if (response.destroyed) cancel.abort();

    const sections = library.select(chat);
    // tradeoff: the whole answer is held to resolve citations and slow-client backpressure is
    // ignored; both are bounded by the model's output limit, which suits a single local user.
    let text = '';
    const markers = createMarkerStream();
    const send = (chunk: string): void => {
      if (chunk === '') return;
      text += chunk;
      writeEvent(response, { event: 'delta', data: { text: chunk } });
    };
    try {
      for await (const delta of streamCompletion(target, buildMessages(chat, sections), cancel.signal)) {
        if (!response.headersSent) openStream(reply);
        send(markers.push(delta));
      }
      send(markers.flush());
      writeEvent(response, { event: 'sources', data: { sources: citedSources(text, sections) } });
      writeEvent(response, { event: 'done', data: {} });
      response.end();
      return reply;
    } catch (error) {
      if (cancel.signal.aborted) return reply.hijack();
      const code = error instanceof UpstreamError ? error.code : 'internal';
      errorCodes.set(response, code);
      if (!response.headersSent) return sendError(reply, code);
      send(markers.flush());
      writeEvent(response, { event: 'error', data: { code } });
      response.end();
      return reply;
    }
  }

  function sendError(reply: FastifyReply, code: ChatErrorCode, status = HTTP_STATUS[code]): FastifyReply {
    errorCodes.set(reply.raw, code);
    const body: ChatErrorBody = { error: { code } };
    return reply.code(status).header('cache-control', 'no-store').send(body);
  }
}

function openStream(reply: FastifyReply): void {
  reply.hijack();
  reply.raw.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-store',
    'x-accel-buffering': 'no',
  });
}

function writeEvent(response: ServerResponse, { event, data }: ChatStreamEvent): void {
  response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

// Only ids that were both cited and actually sent become sources, so an invented [S99] is dropped.
function citedSources(text: string, sections: readonly ChatSection[]): ChatSource[] {
  const cited = new Set([...text.matchAll(/\[(S\d+)\]/g)].map((match) => match[1]));
  return sections.flatMap((section, i) => {
    const id = `S${i + 1}`;
    if (!cited.has(id)) return [];
    const { lessonId, anchor, title, heading, url } = section;
    return [{ id, lessonId, anchor, title, heading, url }];
  });
}

async function main(): Promise<void> {
  const config = readConfig(process.env);
  const app = buildApp({
    library: loadLibrary(config.indexPath),
    upstream: config.upstream,
    allowedHosts: config.allowedHosts,
    log: (entry) => process.stdout.write(`${JSON.stringify(entry)}\n`),
  });
  await app.listen({ host: config.host, port: config.port });

  const shutdown = (): void => {
    void app.close().then(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  // Present only when spawned by scripts/local.mjs: report the port, and never outlive the parent.
  if (process.send) {
    process.once('disconnect', shutdown);
    const address = app.server.address();
    process.send({ port: typeof address === 'object' ? address?.port : undefined });
  }
  console.log(`chat service listening on ${config.host} (${config.upstream ? 'ready' : 'unconfigured'})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    // Startup errors come from our own config and index checks, which never include values.
    console.error(`chat service failed to start: ${error instanceof Error ? error.message : 'unknown error'}`);
    process.exit(1);
  });
}
