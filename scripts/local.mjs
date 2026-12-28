// No-Docker server for the built site. Routing must stay identical to nginx.conf / nginx.chat.conf.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createReadStream, existsSync, readFileSync, realpathSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BODY_LIMIT_BYTES = 128 * 1024;
const PROXY_TIMEOUT_MS = 600_000;
const CHILD_START_TIMEOUT_MS = 30_000;
const CHILD_STOP_TIMEOUT_MS = 3_000;
const HOP_BY_HOP = ['connection', 'keep-alive', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade'];
// The user's older names. Only passed through here: server/chat/config.ts decides whether they apply.
const LEGACY_NAMES = ['OMNIROUTE_API_URL', 'OMNIROUTE_MODEL_NAME', 'OMNIROUTE_API_KEY'];
// Keeps a diagram opened directly from running script.
const SVG_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'text/xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

const children = [];
let chatPort = null;
let stopping = false;
let server = null;

main().catch((error) => {
  console.error(`[ml-atlas] ${error.message}`);
  void stop(1);
});

async function main() {
  const { values: flags } = parseArgs({
    options: {
      chat: { type: 'boolean', default: false },
      mock: { type: 'boolean', default: false },
      dist: { type: 'string', default: join(ROOT, 'dist') },
      dotenv: { type: 'string' }, // not --env-file: node itself claims that name
    },
  });
  const withChat = flags.chat || flags.mock;
  // Read mode never opens .env; mock mode must not either.
  const env = flags.chat && !flags.mock ? withDotenv(flags.dotenv) : { ...process.env };

  const dist = resolve(flags.dist);
  if (!existsSync(join(dist, 'index.html'))) {
    throw new Error(`no built site at ${dist} (index.html missing). Run "npm run build" first, or use "npm run local".`);
  }
  const indexPath = resolve(env.CHAT_INDEX_PATH || join(ROOT, 'dist-chat/chat-index.json'));
  if (withChat && !existsSync(indexPath)) {
    throw new Error(`chat index not found at ${indexPath}. Run "npm run build" first.`);
  }

  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => void stop(0));
  process.on('exit', () => children.forEach((child) => child.kill('SIGKILL')));

  const bind = env.ML_ATLAS_BIND || '127.0.0.1';
  const port = await listen(createHandler(realpathSync.native(dist), withChat), bind, readPort(env, 'ML_ATLAS_PORT', 8080));
  if (withChat) await startChat(env, bind, indexPath, flags.mock);

  const host = bind === '127.0.0.1' || bind === '0.0.0.0' ? 'localhost' : bind.includes(':') ? `[${bind}]` : bind;
  const mode = flags.mock ? 'chat with mock model' : flags.chat ? 'chat' : 'read';
  console.log(`[ml-atlas] ready at http://${host}:${port} (${mode} mode) - Ctrl+C to stop`);
}

function withDotenv(path) {
  const file = path ?? join(ROOT, '.env');
  if (path !== undefined && !existsSync(file)) throw new Error(`env file not found: ${file}`);
  // Process env always wins, including empty values.
  return { ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env };
}

function readPort(env, name, fallback) {
  const value = Number(env[name] || fallback);
  if (!Number.isInteger(value) || value < 0 || value > 65535) throw new Error(`${name} is not a valid port`);
  return value;
}

async function listen(handler, bind, port) {
  server = createServer(handler);
  server.listen(port, bind);
  try {
    await once(server, 'listening');
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw new Error(`cannot listen on ${bind}:${port} (${error.code})`);
    throw new Error(`port ${port} is already in use. Stop the other program or set ML_ATLAS_PORT.`);
  }
  return server.address().port;
}

async function startChat(env, bind, indexPath, mock) {
  const mockPort = mock ? readPort(env, 'MOCK_PORT', 8788) : 0;
  const requestedChatPort = readPort(env, 'CHAT_PORT', 8787);
  const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('OMNIROUTE_')));
  // Nothing else from .env reaches a child, and only the real chat mode sees the legacy names.
  const childEnv = { ...baseEnv };
  for (const [name, value] of Object.entries(env)) {
    if (name.startsWith('CHAT_') || (!mock && LEGACY_NAMES.includes(name))) childEnv[name] = value;
  }
  Object.assign(childEnv, {
    CHAT_HOST: '127.0.0.1',
    CHAT_PORT: String(requestedChatPort),
    CHAT_INDEX_PATH: indexPath,
    ML_ATLAS_BIND: bind,
  });

  if (mock) {
    const actual = await startChild('mock model', ['server/mock-model/index.ts'], {
      ...baseEnv,
      MOCK_HOST: '127.0.0.1',
      MOCK_PORT: String(mockPort),
    });
    Object.assign(childEnv, { CHAT_BASE_URL: `http://127.0.0.1:${actual}/v1`, CHAT_MODEL: 'mock', CHAT_API_KEY: '' });
    console.log(`[ml-atlas] mock model stats: http://127.0.0.1:${actual}/__mock/stats`);
  }
  chatPort = await startChild('chat service', ['--import', 'tsx', 'server/chat/index.ts'], childEnv);
}

// Children report { port } over IPC once listening, so a port held by another program cannot be
// mistaken for our own service. They also exit by themselves if this process disappears.
async function startChild(name, args, env) {
  const child = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
  children.push(child);
  const port = await new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error(`${name} did not start in time`)), CHILD_START_TIMEOUT_MS);
    const failed = () => {
      clearTimeout(timer);
      fail(new Error(`${name} failed to start (see the message above)`));
    };
    child.once('error', failed);
    child.once('exit', failed);
    child.once('message', (message) => {
      clearTimeout(timer);
      child.off('exit', failed);
      done(message.port);
    });
  });
  child.once('exit', (code, signal) => {
    if (!stopping) console.error(`[ml-atlas] ${name} exited (${signal ?? code}); lessons are still served`);
  });
  return port;
}

async function stop(code) {
  if (stopping) return;
  stopping = true;
  server?.close();
  server?.closeAllConnections();
  await Promise.all(children.map(terminate));
  process.exit(code);
}

async function terminate(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGTERM');
  const timeout = new AbortController();
  await Promise.race([
    exited,
    sleep(CHILD_STOP_TIMEOUT_MS, undefined, { signal: timeout.signal }).then(() => child.kill('SIGKILL')),
  ]);
  timeout.abort();
}

function createHandler(dist, withChat) {
  return (req, res) => {
    void route(req, res, dist, withChat).catch((error) => {
      console.error(`[ml-atlas] request failed: ${error.code ?? error.name}`);
      if (res.headersSent) res.destroy();
      else sendText(res, 500, '500 Internal Server Error');
    });
  };
}

async function route(req, res, dist, withChat) {
  const rawPath = req.url.split('?', 1)[0];
  const path = normalizePath(rawPath);
  if (path === null) return sendText(res, 400, '400 Bad Request');

  if (path === '/api/chat' || path === '/api/chat/status') {
    if (withChat) return proxy(req, res);
    if (path === '/api/chat') return sendJson(res, 503, { error: { code: 'chat_off' } });
    return sendJson(res, 200, { mode: 'off' });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, '405 Method Not Allowed');

  const target = join(dist, path);
  if (path.endsWith('/')) {
    if (await isFile(join(target, 'index.html'))) return sendFile(req, res, 200, join(target, 'index.html'));
  } else if (await isFile(join(target, 'index.html'))) {
    // Relative Location keeps the host and port the browser used.
    const location = encodeURI(path).replaceAll('?', '%3F').replaceAll('#', '%23');
    res.writeHead(301, { location: `${location}/${req.url.slice(rawPath.length)}`, 'content-length': 0 });
    return res.end();
  } else if (await isFile(target)) {
    return sendFile(req, res, 200, target);
  }

  const locale = /^\/(th|en)\//.exec(path)?.[1];
  const errorPage = join(dist, locale ? `${locale}/not-found/index.html` : '404.html');
  if (await isFile(errorPage)) return sendFile(req, res, 404, errorPage);
  return sendText(res, 404, '404 Not Found');
}

// Decoded, dot segments resolved and slashes merged like Nginx; null if it would leave the root.
// Merged slashes also stop "//host" from turning the 301 into an off-site redirect.
function normalizePath(rawPath) {
  if (!rawPath.startsWith('/')) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null; // malformed percent-encoding is a client error, answered with 400
  }
  if (decoded.includes('\0')) return null;
  const segments = [];
  for (const segment of decoded.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment !== '..') segments.push(segment);
    else if (segments.pop() === undefined) return null;
  }
  const isDirectory = /\/(\.\.?)?$/.test(decoded);
  return `/${segments.join('/')}${isDirectory && segments.length > 0 ? '/' : ''}`;
}

// The realpath comparison keeps lookups case-sensitive on macOS (as on Linux) and inside the root.
async function isFile(path) {
  try {
    return (await stat(path)).isFile() && realpathSync.native(path) === path;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'ENAMETOOLONG'].includes(error.code)) return false;
    throw error;
  }
}

async function sendFile(req, res, status, path) {
  const { size } = await stat(path);
  // The client can leave during the await; pipeline would then throw and leave the new file stream open.
  if (res.destroyed) return;
  const extension = extname(path).toLowerCase();
  res.writeHead(status, {
    'content-type': MIME_TYPES[extension] ?? 'application/octet-stream',
    'content-length': size,
    ...(extension === '.svg' ? { 'content-security-policy': SVG_CSP } : {}),
  });
  if (req.method === 'HEAD') return res.end();
  // pipeline, unlike pipe, also closes the file when the client goes away mid-download.
  pipeline(createReadStream(path), res, (error) => {
    if (error && error.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error(`[ml-atlas] send failed: ${error.code}`);
  });
}

function proxy(req, res) {
  if (Number(req.headers['content-length']) > BODY_LIMIT_BYTES) {
    return sendJson(res, 413, { error: { code: 'payload_too_large' } });
  }
  if (chatPort === null) return sendJson(res, 502, { error: { code: 'upstream_error' } });

  // Only POST has a body here. A forwarded GET body would have no framing and be read as a new request.
  const hasBody = req.method === 'POST';
  const headers = endToEnd(req.headers);
  if (!hasBody) delete headers['content-length'];

  let timedOut = false;
  const upstream = httpRequest({
    host: '127.0.0.1',
    port: chatPort,
    method: req.method,
    path: req.url,
    headers,
    agent: false,
  });
  upstream.setTimeout(PROXY_TIMEOUT_MS, () => {
    timedOut = true;
    upstream.destroy(new Error('timeout'));
  });
  upstream.on('response', (incoming) => {
    res.writeHead(incoming.statusCode, endToEnd(incoming.headers));
    res.flushHeaders();
    incoming.on('error', () => res.destroy());
    incoming.pipe(res); // no buffering: each chunk is written as it arrives
  });
  upstream.on('error', () => {
    if (res.headersSent) return res.destroy();
    sendJson(res, timedOut ? 504 : 502, { error: { code: timedOut ? 'upstream_timeout' : 'upstream_error' } });
  });
  // Browser cancel closes our response; dropping the upstream request lets chat abort the model call.
  res.on('close', () => {
    if (!res.writableFinished) upstream.destroy();
  });
  if (hasBody) return req.pipe(upstream);
  req.resume();
  upstream.end();
}

function endToEnd(headers) {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !HOP_BY_HOP.includes(name)));
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function sendText(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(text);
}
