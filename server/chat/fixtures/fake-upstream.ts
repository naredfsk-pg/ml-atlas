import { createServer } from 'node:http';
import type { IncomingHttpHeaders, ServerResponse } from 'node:http';

export interface UpstreamCall {
  readonly headers: IncomingHttpHeaders;
  readonly path: string;
  readonly body: string;
  // Resolves when the caller closes the connection before the response was completed.
  readonly aborted: Promise<void>;
}

export interface FakeUpstream {
  readonly baseUrl: string;
  readonly calls: UpstreamCall[];
  nextCall(): Promise<UpstreamCall>;
  close(): Promise<void>;
}

export type Respond = (response: ServerResponse, call: UpstreamCall) => void | Promise<void>;

export async function startFakeUpstream(respond: Respond): Promise<FakeUpstream> {
  const calls: UpstreamCall[] = [];
  const waiters: ((call: UpstreamCall) => void)[] = [];
  const server = createServer((request, response) => {
    const aborted = new Promise<void>((resolve) => {
      response.on('close', () => {
        if (!response.writableEnded) resolve();
      });
    });
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const call = { headers: request.headers, path: request.url ?? '', body: Buffer.concat(chunks).toString(), aborted };
      calls.push(call);
      waiters.shift()?.(call);
      void respond(response, call);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (typeof address !== 'object' || address === null) throw new Error('no address');
  return {
    baseUrl: `http://127.0.0.1:${address.port}/v1`,
    calls,
    nextCall: () => new Promise((resolve) => waiters.push(resolve)),
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

export function startSse(response: ServerResponse): void {
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  response.flushHeaders();
}

export function sendDelta(response: ServerResponse, content: string): void {
  response.write(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`);
}

export function endSse(response: ServerResponse): void {
  response.end('data: [DONE]\n\n');
}
