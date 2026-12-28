export const PORTS = {
  read: { web: 18180 },
  mock: { web: 18181, chat: 18791, model: 18792 },
  timeout: { web: 18182, chat: 18793, model: 18794 },
  unconfigured: { web: 18183, chat: 18795 },
} as const;

/** Set all of these (origins, no trailing slash) to test servers that are already running. */
export const SERVER_VARIABLES = [
  'E2E_READ_URL', 'E2E_CHAT_URL', 'E2E_TIMEOUT_URL', 'E2E_UNCONFIGURED_URL', 'E2E_MOCK_MODEL_URL',
] as const;

const origin = (variable: (typeof SERVER_VARIABLES)[number], port: number): string =>
  process.env[variable] || `http://127.0.0.1:${port}`;

export const READ_URL = origin('E2E_READ_URL', PORTS.read.web);
export const CHAT_URL = origin('E2E_CHAT_URL', PORTS.mock.web);
export const TIMEOUT_URL = origin('E2E_TIMEOUT_URL', PORTS.timeout.web);
export const UNCONFIGURED_URL = origin('E2E_UNCONFIGURED_URL', PORTS.unconfigured.web);
export const MOCK_MODEL_URL = origin('E2E_MOCK_MODEL_URL', PORTS.mock.model);

export const APP_ORIGINS: readonly string[] = [READ_URL, CHAT_URL, TIMEOUT_URL, UNCONFIGURED_URL];
