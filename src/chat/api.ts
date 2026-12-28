// The browser side of the chat HTTP API. Responses come from outside the page, so their shape is checked here.
import type { ChatErrorCode, ChatRequest, ChatSource, ChatStatus } from '../contracts/chat.ts';
import { keepingPlace } from './keepPlace.ts';
import { createSseDecoder } from './sse.ts';

export type PanelStatus = ChatStatus | { mode: 'unreachable' };
export type ChatFailure = ChatErrorCode | 'network';
export type ChatOutcome = { ok: true; sources: ChatSource[] } | { ok: false; code: ChatFailure };

const STATUS_TIMEOUT_MS = 10_000;
const ERROR_CODES: Record<ChatErrorCode, true> = {
  invalid_request: true,
  payload_too_large: true,
  chat_off: true,
  chat_unconfigured: true,
  upstream_error: true,
  upstream_timeout: true,
  internal: true,
};

let newestRequest: Promise<PanelStatus> | undefined;
let knownStatus: PanelStatus | undefined;

/**
 * Fetches the status and records it on <html>, where CSS shows the "ask about this step" buttons. A request
 * that a later one has overtaken never applies or returns its own answer, which may be out of date.
 */
export function refreshStatus(): Promise<PanelStatus> {
  const request: Promise<PanelStatus> = requestStatus().then((status) => {
    if (request !== newestRequest) return knownStatus ?? newestRequest!;
    knownStatus = status;
    // The mode shows or hides buttons above the reader, often just after an anchor was followed.
    keepingPlace(() => {
      document.documentElement.dataset.chat = status.mode;
    });
    return status;
  });
  newestRequest = request;
  return request;
}

export async function requestStatus(): Promise<PanelStatus> {
  try {
    const response = await fetch('/api/chat/status', { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`status request returned ${response.status}`);
    const body = (await response.json()) as { mode?: unknown; external?: unknown };
    if (body.mode === 'off' || body.mode === 'unconfigured') return { mode: body.mode };
    if (body.mode === 'ready' && typeof body.external === 'boolean') return { mode: 'ready', external: body.external };
    throw new Error('status response has an unknown shape');
  } catch (error) {
    console.warn('[ml-atlas] the chat service cannot be reached', error);
    return { mode: 'unreachable' };
  }
}

/** Resolves with the outcome of one question. Rejects only when `signal` was aborted by the reader. */
export async function streamChat(
  request: ChatRequest,
  signal: AbortSignal,
  onDelta: (text: string) => void,
): Promise<ChatOutcome> {
  try {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!response.ok) return { ok: false, code: await failureOf(response) };
    if (!response.body) throw new Error('answer has no body');

    const reader = response.body.getReader();
    const decode = createSseDecoder();
    let sources: ChatSource[] = [];
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      for (const { event, data } of decode(chunk.value)) {
        const payload = JSON.parse(data) as { text?: unknown; sources?: unknown; code?: unknown };
        if (event === 'delta' && typeof payload.text === 'string') onDelta(payload.text);
        if (event === 'sources') sources = readSources(payload.sources);
        if (event === 'error') return { ok: false, code: readCode(payload.code) };
        if (event === 'done') return { ok: true, sources };
      }
    }
    throw new Error('answer stream ended early');
  } catch (error) {
    if (signal.aborted) throw error;
    console.warn('[ml-atlas] the answer did not arrive', error);
    return { ok: false, code: 'network' };
  }
}

async function failureOf(response: Response): Promise<ChatFailure> {
  // A proxy can answer with HTML, which is simply an error without a code.
  const body = (await response.json().catch(() => null)) as { error?: { code?: unknown } } | null;
  return readCode(body?.error?.code);
}

const readCode = (code: unknown): ChatFailure =>
  typeof code === 'string' && Object.hasOwn(ERROR_CODES, code) ? (code as ChatErrorCode) : 'network';

// Source URLs become links, so only same-site paths are accepted.
function readSources(value: unknown): ChatSource[] {
  if (!Array.isArray(value)) throw new Error('sources is not a list');
  return (value as ChatSource[]).filter(
    ({ id, url }) =>
      typeof id === 'string' &&
      typeof url === 'string' &&
      url.startsWith('/') &&
      !url.startsWith('//') &&
      // Browsers read `\` as `/` and drop tabs and line breaks, which would turn a path into another site.
      !/[\\\t\n\r]/.test(url),
  );
}
