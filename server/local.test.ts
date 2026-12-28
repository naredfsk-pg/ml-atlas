import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { endSse, sendDelta, startFakeUpstream, startSse } from './chat/fixtures/fake-upstream.ts';
import type { FakeUpstream } from './chat/fixtures/fake-upstream.ts';

// Every case starts real processes, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const root = fileURLToPath(new URL('..', import.meta.url));
const script = join(root, 'scripts/local.mjs');
const chatIndex = join(root, 'server/chat/fixtures/chat-index.json');

let dir: string;
let dist: string;
const running: ChildProcess[] = [];
let fake: FakeUpstream | undefined;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'ml-atlas-local-'));
  dist = join(dir, 'dist');
  const pages = ['index.html', '404.html', 'th/index.html', 'th/search/index.html', 'th/not-found/index.html'];
  for (const page of [...pages, 'en/index.html', 'en/not-found/index.html', '_astro/app.js', 'search-index.json']) {
    mkdirSync(dirname(join(dist, page)), { recursive: true });
    writeFileSync(join(dist, page), `content of ${page}`);
  }
  writeFileSync(join(dist, 'logo.svg'), '<svg/>');
  writeFileSync(join(dist, 'UPPER.SVG'), '<svg/>');
  writeFileSync(join(dist, 'big.bin'), Buffer.alloc(16 * 1024 * 1024));
  writeFileSync(join(dir, 'secret.txt'), 'outside the root');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
afterEach(async () => {
  for (const child of running.splice(0)) await stop(child);
  await fake?.close();
  fake = undefined;
});

// A clean environment: nothing from the developer's shell may select a real model endpoint.
const cleanEnv = (extra: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({
  PATH: process.env.PATH,
  ML_ATLAS_PORT: '0',
  CHAT_PORT: '0',
  MOCK_PORT: '0',
  CHAT_INDEX_PATH: chatIndex,
  ...extra,
});

async function start(args: string[], env: NodeJS.ProcessEnv = {}): Promise<{ url: string; output: () => string }> {
  const child = spawn(process.execPath, [script, `--dist=${dist}`, ...args], { env: cleanEnv(env) });
  running.push(child);
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  const url = await vi.waitFor(
    () => {
      const match = /ready at (http:\/\/localhost:\d+)/.exec(output);
      if (!match?.[1]) throw new Error(`not ready: ${output}`);
      return match[1];
    },
    { timeout: 25_000 },
  );
  return { url, output: () => output };
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  await exited;
}

// node:http keeps the path exactly as written (fetch would resolve "..").
function raw(url: string, path: string): Promise<{ status: number; location: string | undefined; body: string }> {
  const { hostname, port } = new URL(url);
  return new Promise((resolve, reject) => {
    request({ hostname, port, path }, (response) => {
      let body = '';
      response.on('data', (chunk: Buffer) => (body += chunk.toString()));
      response.on('end', () =>
        resolve({ status: response.statusCode ?? 0, location: response.headers.location, body }),
      );
    })
      .on('error', reject)
      .end();
  });
}

function abandonDownload(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const outgoing = request(url, (response) => {
      response.once('data', () => {
        outgoing.destroy();
        resolve();
      });
    });
    outgoing.on('error', reject);
    outgoing.end();
  });
}

// File descriptors the process still holds on a file.
function openHandles(pid: number, name: string): number {
  const fdDir = `/proc/${pid}/fd`;
  const paths = existsSync(fdDir)
    ? readdirSync(fdDir).map((fd) => readlinkSync(join(fdDir, fd)))
    : execFileSync('lsof', ['-p', String(pid), '-Fn'], { encoding: 'utf8' }).split('\n');
  return paths.filter((path) => path.endsWith(name)).length;
}

const chat = (url: string, question = 'ATTN'): Promise<Response> =>
  fetch(`${url}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question, locale: 'en', history: [], lessonId: null, snapshot: null }),
  });

const exitOf = async (args: string[], env: NodeJS.ProcessEnv = {}): Promise<{ code: number; output: string }> => {
  const child = spawn(process.execPath, [script, ...args], { env: cleanEnv(env) });
  running.push(child);
  let output = '';
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
  const [code] = (await once(child, 'close')) as [number];
  return { code, output };
};

describe('static serving', () => {
  it('matches the Nginx rules', async () => {
    const { url } = await start([]);
    expect(await raw(url, '/th/')).toMatchObject({ status: 200, body: 'content of th/index.html' });
    expect(await raw(url, '/th/search?q=a%20b')).toMatchObject({ status: 301, location: '/th/search/?q=a%20b' });
    expect(await raw(url, '//th')).toMatchObject({ status: 301, location: '/th/' });
    expect(await raw(url, '/th/nope/')).toMatchObject({ status: 404, body: 'content of th/not-found/index.html' });
    expect(await raw(url, '/en/nope')).toMatchObject({ status: 404, body: 'content of en/not-found/index.html' });
    expect(await raw(url, '/nope')).toMatchObject({ status: 404, body: 'content of 404.html' });
    expect(await raw(url, '/_astro/')).toMatchObject({ status: 404 });
    expect(await raw(url, '/TH/')).toMatchObject({ status: 404 });
    expect(await raw(url, '/chat-index.json')).toMatchObject({ status: 404 });
    for (const [path, type] of [
      ['/_astro/app.js', 'application/javascript'],
      ['/search-index.json', 'application/json'],
      ['/th/', 'text/html'],
    ]) {
      expect((await fetch(`${url}${path}`)).headers.get('content-type')).toContain(type);
    }
    expect((await fetch(`${url}/th/`, { method: 'POST' })).status).toBe(405);
  });

  it('opens no file for a client that left before the answer started', async () => {
    const { url, output } = await start([]);
    const pid = running.at(-1)?.pid ?? 0;
    for (let i = 0; i < 20; i += 1) {
      await new Promise<void>((resolve) => {
        const socket = connect(Number(new URL(url).port), '127.0.0.1', () => {
          socket.write('GET /search-index.json HTTP/1.1\r\nHost: localhost\r\n\r\n', () => {
            socket.resetAndDestroy();
            resolve();
          });
        });
        socket.on('error', () => undefined);
      });
    }
    expect((await fetch(`${url}/th/`)).status).toBe(200); // the aborted requests have been handled by now
    await vi.waitFor(() => expect(openHandles(pid, 'search-index.json')).toBe(0), { timeout: 5_000 });
    expect(output()).not.toContain('ERR_STREAM');
  });

  it('sends a sandboxing CSP with every SVG and nothing else', async () => {
    const { url } = await start([]);
    for (const path of ['/logo.svg', '/UPPER.SVG']) {
      for (const method of ['GET', 'HEAD']) {
        const response = await fetch(`${url}${path}`, { method });
        expect(response.headers.get('content-security-policy')).toBe(
          "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        );
      }
    }
    for (const path of ['/th/', '/_astro/app.js', '/nope.svg']) {
      expect((await fetch(`${url}${path}`)).headers.get('content-security-policy')).toBeNull();
    }
  });

  it('closes the file when a download is abandoned', async () => {
    const { url } = await start([]);
    const pid = running[running.length - 1]!.pid!;
    await Promise.all(Array.from({ length: 40 }, () => abandonDownload(`${url}/big.bin`)));
    await vi.waitFor(() => expect(openHandles(pid, 'big.bin')).toBe(0), { timeout: 3000 });
  });

  it.each(['/../secret.txt', '/%2e%2e/secret.txt', '/th/..%2f..%2fsecret.txt', '/%00', '/%zz'])(
    'refuses %s',
    async (path) => {
      const { url } = await start([]);
      const response = await raw(url, path);
      expect(response.status).toBe(400);
      expect(response.body).not.toContain('outside the root');
    },
  );
});

describe('modes', () => {
  it('read mode answers chat itself and ignores the env file', async () => {
    const envFile = join(dir, 'read.env');
    writeFileSync(envFile, 'CHAT_BASE_URL=http://127.0.0.1:1/v1\nCHAT_MODEL=m\n');
    const { url } = await start([`--dotenv=${envFile}`]);
    expect(await (await fetch(`${url}/api/chat/status`)).json()).toEqual({ mode: 'off' });
    const response = await chat(url);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: 'chat_off' } });
  });

  it('--chat falls back to OMNIROUTE_* from the env file', async () => {
    fake = await startFakeUpstream((response) => (startSse(response), sendDelta(response, 'hi'), endSse(response)));
    const envFile = join(dir, 'legacy.env');
    writeFileSync(
      envFile,
      `OMNIROUTE_API_URL=${fake.baseUrl}\nOMNIROUTE_MODEL_NAME=legacy-model\nOMNIROUTE_API_KEY=fake-legacy-key\n`,
    );
    const { url, output } = await start(['--chat', `--dotenv=${envFile}`]);
    expect(await (await chat(url)).text()).toContain('event: done');
    expect(fake.calls[0]?.headers.authorization).toBe('Bearer fake-legacy-key');
    expect(JSON.parse(fake.calls[0]?.body ?? '{}')).toMatchObject({ model: 'legacy-model' });
    expect(output()).not.toContain('fake-legacy-key');
  });

  it('--chat: CHAT_* beats the fallback and process env beats the file, even when empty', async () => {
    const envFile = join(dir, 'both.env');
    writeFileSync(
      envFile,
      'CHAT_BASE_URL=http://127.0.0.1:1/v1\nCHAT_MODEL=m\nOMNIROUTE_API_URL=http://127.0.0.1:1/v1\nOMNIROUTE_MODEL_NAME=o\n',
    );
    const ready = await start(['--chat', `--dotenv=${envFile}`]);
    expect(await (await fetch(`${ready.url}/api/chat/status`)).json()).toEqual({ mode: 'ready', external: false });
    expect((await chat(ready.url)).status).toBe(502);
    const off = await start(['--chat', `--dotenv=${envFile}`], { CHAT_MODEL: '' });
    expect(await (await fetch(`${off.url}/api/chat/status`)).json()).toEqual({ mode: 'unconfigured' });
  });

  it('--chat never sends the OMNIROUTE key or model to a configured CHAT_BASE_URL', async () => {
    fake = await startFakeUpstream((response) => (startSse(response), sendDelta(response, 'hi'), endSse(response)));
    const envFile = join(dir, 'mixed.env');
    writeFileSync(
      envFile,
      'OMNIROUTE_API_URL=http://127.0.0.1:1/v1\nOMNIROUTE_MODEL_NAME=legacy-model\nOMNIROUTE_API_KEY=fake-legacy-key\n',
    );
    const own = await start(['--chat', `--dotenv=${envFile}`], { CHAT_BASE_URL: fake.baseUrl, CHAT_MODEL: 'own' });
    expect(await (await chat(own.url)).text()).toContain('event: done');
    expect(fake.calls[0]?.headers.authorization).toBeUndefined();
    const noModel = await start(['--chat', `--dotenv=${envFile}`], { CHAT_BASE_URL: fake.baseUrl });
    expect(await (await fetch(`${noModel.url}/api/chat/status`)).json()).toEqual({ mode: 'unconfigured' });
  });

  it('forwards Host so the chat service can refuse a rebound name', async () => {
    const { url } = await start(['--mock']);
    const port = new URL(url).port;
    expect(await withHost(url, `evil.example:${port}`)).toBe(403);
    expect(await withHost(url, `localhost:${port}`)).toBe(200);
  });

  it('does not forward a body with GET, which upstream would read as a second request', async () => {
    const { url } = await start(['--mock']);
    const status = await new Promise<number>((resolve, reject) => {
      const headers = { 'transfer-encoding': 'chunked' };
      const outgoing = request(`${url}/api/chat/status`, { headers }, (response) => {
        response.resume().on('end', () => resolve(response.statusCode ?? 0));
      });
      outgoing.on('error', reject);
      outgoing.end('GET /smuggled HTTP/1.1\r\nHost: localhost\r\n\r\n');
    });
    expect(status).toBe(200);
  });

  it('--mock overrides configured endpoints and leaves no orphan on SIGINT', async () => {
    const { url, output } = await start(['--mock'], { CHAT_BASE_URL: 'http://127.0.0.1:1/v1', CHAT_API_KEY: 'x' });
    expect(await (await fetch(`${url}/api/chat/status`)).json()).toEqual({ mode: 'ready', external: false });
    expect(await (await chat(url)).text()).toContain('"id":"S1"');

    const statsUrl = /mock model stats: (\S+)/.exec(output())?.[1] ?? '';
    const controller = new AbortController();
    const slow = fetch(`${url}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: '[mock:slow]', locale: 'en', history: [], lessonId: null, snapshot: null }),
      signal: controller.signal,
    }).catch(() => undefined);
    await vi.waitFor(async () => expect(await (await fetch(statsUrl)).json()).toMatchObject({ requests: 2 }));
    controller.abort();
    await slow;
    await vi.waitFor(async () => expect(await (await fetch(statsUrl)).json()).toMatchObject({ aborted: 1 }));

    const parent = running.pop()!;
    const exited = once(parent, 'exit');
    parent.kill('SIGINT');
    expect(await exited).toEqual([0, null]);
    await expect(fetch(statsUrl)).rejects.toThrow();
  });
});

function withHost(url: string, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    request(`${url}/api/chat/status`, { headers: { host } }, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    })
      .on('error', reject)
      .end();
  });
}

// Nginx is not available to the tests, so this only guards the two files against drifting apart.
describe('nginx configs', () => {
  it('share the same static site block', () => {
    const block = (name: string): string | undefined =>
      readFileSync(join(root, name), 'utf8').split('# --- static site')[1];
    expect(block('nginx.conf')).toContain('absolute_redirect off;');
    expect(block('nginx.chat.conf')).toBe(block('nginx.conf'));
  });

  it.each(['nginx.conf', 'nginx.chat.conf'])('%s adds the SVG CSP from the server level', (name) => {
    const config = readFileSync(join(root, name), 'utf8');
    expect(config).toMatch(/map \$uri \$svg_csp \{[^}]*~\*\\\.svg\$ +"default-src 'none'; style-src 'unsafe-inline'; sandbox";/);
    expect(config.split('# --- static site')[1]).toContain('add_header Content-Security-Policy $svg_csp always;');
  });

  it('passes the original Host to the chat service', () => {
    expect(readFileSync(join(root, 'nginx.chat.conf'), 'utf8')).toContain('proxy_set_header Host $http_host;');
  });
});

describe('startup errors', () => {
  it('names a missing dist', async () => {
    const result = await exitOf([`--dist=${join(dir, 'nothing')}`]);
    expect(result.code).toBe(1);
    expect(result.output).toContain('npm run build');
  });

  it('names a taken port', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const address = blocker.address();
    const port = String(typeof address === 'object' ? address?.port : 0);
    const result = await exitOf([`--dist=${dist}`], { ML_ATLAS_PORT: port });
    blocker.close();
    expect(result.code).toBe(1);
    expect(result.output).toContain(`port ${port} is already in use`);
  });

  it('stops everything when the chat service cannot start', async () => {
    writeFileSync(join(dir, 'empty.env'), '');
    const bad = await exitOf([`--dist=${dist}`, '--chat', `--dotenv=${join(dir, 'empty.env')}`], {
      CHAT_BASE_URL: 'secret-not-a-url',
    });
    expect(bad.code).toBe(1);
    expect(bad.output).toContain('CHAT_BASE_URL');
    expect(bad.output).not.toContain('secret-not-a-url');
  });
});
