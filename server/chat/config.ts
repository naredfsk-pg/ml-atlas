export interface Upstream {
  readonly url: string;
  readonly model: string;
  readonly apiKey: string | null;
  readonly external: boolean;
  readonly firstTokenTimeoutMs: number;
  readonly idleTimeoutMs: number;
}

// Node's fetch gives up after 300 s on its own, so a longer timeout could not be honoured.
const MAX_TIMEOUT_MS = 300_000;

export interface ChatConfig {
  readonly host: string;
  readonly port: number;
  readonly indexPath: string;
  readonly upstream: Upstream | null; // null = unconfigured
  readonly allowedHosts: ReadonlySet<string> | null; // Host names accepted (DNS rebinding); null = any
}

// Error messages name the variable only: values may hold credentials.
export function readConfig(env: NodeJS.ProcessEnv): ChatConfig {
  // The user's older OMNIROUTE_* names apply only while CHAT_BASE_URL is unset (empty counts as
  // set), so that their key is never sent to a different provider.
  const legacy = env.CHAT_BASE_URL === undefined;
  const baseUrl = (legacy ? env.OMNIROUTE_API_URL : env.CHAT_BASE_URL)?.trim() ?? '';
  const model = (env.CHAT_MODEL ?? (legacy ? env.OMNIROUTE_MODEL_NAME : undefined))?.trim() ?? '';
  const apiKey = (env.CHAT_API_KEY ?? (legacy ? env.OMNIROUTE_API_KEY : undefined))?.trim() || null;
  const parsedUrl = baseUrl === '' ? null : parseBaseUrl(baseUrl, legacy ? 'OMNIROUTE_API_URL' : 'CHAT_BASE_URL');
  const firstTokenTimeoutMs = readInteger(env, 'CHAT_FIRST_TOKEN_TIMEOUT_MS', 30_000, 1, MAX_TIMEOUT_MS);
  const idleTimeoutMs = readInteger(env, 'CHAT_IDLE_TIMEOUT_MS', 30_000, 1, MAX_TIMEOUT_MS);
  return {
    host: env.CHAT_HOST?.trim() || '127.0.0.1',
    port: readInteger(env, 'CHAT_PORT', 8787, 0, 65_535),
    indexPath: env.CHAT_INDEX_PATH?.trim() || 'dist-chat/chat-index.json',
    upstream:
      parsedUrl === null || model === ''
        ? null
        : {
            url: `${baseUrl.replace(/\/+$/, '')}/chat/completions`,
            model,
            apiKey,
            external: !isLocalHost(parsedUrl.hostname),
            firstTokenTimeoutMs,
            idleTimeoutMs,
          },
    allowedHosts: allowedHosts(env.ML_ATLAS_BIND?.trim() || '127.0.0.1'),
  };
}

function parseBaseUrl(value: string, name: string): URL {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
    throw new Error(`${name} is not a valid http(s) URL`);
  }
  if (url.username !== '' || url.password !== '' || url.search !== '' || url.hash !== '') {
    throw new Error(`${name} must not contain credentials, a query or a fragment`);
  }
  return url;
}

// Published on loopback only: accept the usual names plus the very address the site is bound to.
function allowedHosts(bind: string): ReadonlySet<string> | null {
  if (!isLoopback(bind)) return null;
  return new Set(['localhost', '127.0.0.1', '[::1]', bind === '::1' ? '[::1]' : bind]);
}

function isLocalHost(hostname: string): boolean {
  return hostname === 'host.docker.internal' || isLoopback(hostname);
}

function isLoopback(host: string): boolean {
  return ['localhost', '::1', '[::1]'].includes(host) || /^127\.\d+\.\d+\.\d+$/.test(host);
}

function readInteger(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name]?.trim() ?? '';
  if (raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return value;
}
