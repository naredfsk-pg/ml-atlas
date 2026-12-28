import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';
import { CHAT_URL, PORTS, READ_URL, SERVER_VARIABLES, TIMEOUT_URL, UNCONFIGURED_URL } from './tests/e2e/env.ts';

// Every server reuses the existing dist/ build (`npm run build` first).
// Model settings are always set explicitly (empty) so no server can pick them up from .env.
const NO_REAL_MODEL = {
  CHAT_BASE_URL: '',
  CHAT_MODEL: '',
  CHAT_API_KEY: '',
  OMNIROUTE_API_URL: '',
  OMNIROUTE_MODEL_NAME: '',
  OMNIROUTE_API_KEY: '',
  ML_ATLAS_BIND: '127.0.0.1',
  CHAT_HOST: '127.0.0.1',
  MOCK_HOST: '127.0.0.1',
  MOCK_MODE: 'success',
  CHAT_IDLE_TIMEOUT_MS: '30000',
  ASTRO_TELEMETRY_DISABLED: '1',
};

type WebServer = Extract<NonNullable<PlaywrightTestConfig['webServer']>, unknown[]>[number];

const serve = (flags: string, readyUrl: string, env: Record<string, string>): WebServer => ({
  command: `npm run serve -- ${flags}`,
  url: readyUrl,
  env: { ...NO_REAL_MODEL, ...env },
  reuseExistingServer: false,
  timeout: 60_000,
});

// All or none: a partial set would silently mix running servers with ones started from the current dist/.
const provided = SERVER_VARIABLES.filter((name) => process.env[name]);
if (provided.length > 0 && provided.length < SERVER_VARIABLES.length) {
  throw new Error(`set all of ${SERVER_VARIABLES.join(', ')} or none of them`);
}

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.spec.ts',
  // tradeoff: one worker because the mock model's last-request and stats are global per process;
  // if the suite gets slow, start one mock server per worker and drop this.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 45_000,
  expect: { timeout: 7_000 },
  reporter: [['list']],
  use: { baseURL: READ_URL, trace: 'retain-on-failure' },
  projects: [
    {
      name: 'desktop',
      grepInvert: /@mobile/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile',
      grepInvert: /@desktop/,
      // HTTP-level specs do not depend on the viewport.
      testIgnore: /\.api\.spec\.ts$/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: provided.length > 0 ? [] : [
    serve('', `${READ_URL}/th/`, { ML_ATLAS_PORT: String(PORTS.read.web) }),
    serve('--mock', `${CHAT_URL}/api/chat/status`, {
      ML_ATLAS_PORT: String(PORTS.mock.web),
      CHAT_PORT: String(PORTS.mock.chat),
      MOCK_PORT: String(PORTS.mock.model),
      CHAT_FIRST_TOKEN_TIMEOUT_MS: '30000',
    }),
    // Same mock setup with a short first-token timeout, so `[mock:slow]` times out.
    serve('--mock', `${TIMEOUT_URL}/api/chat/status`, {
      ML_ATLAS_PORT: String(PORTS.timeout.web),
      CHAT_PORT: String(PORTS.timeout.chat),
      MOCK_PORT: String(PORTS.timeout.model),
      CHAT_FIRST_TOKEN_TIMEOUT_MS: '500',
    }),
    // Chat mode with no model configured (contract section 11).
    serve('--chat', `${UNCONFIGURED_URL}/api/chat/status`, {
      ML_ATLAS_PORT: String(PORTS.unconfigured.web),
      CHAT_PORT: String(PORTS.unconfigured.chat),
    }),
  ],
});
