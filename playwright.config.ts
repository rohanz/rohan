import { defineConfig } from '@playwright/test';

const externalBaseURL = process.env.PW_BASE_URL;
const STUB_PORT = 4399;

// E2E suite runs against the PRODUCTION build (astro preview), not the dev
// server — the camera-ride engine behaves identically but prod is what ships.
//
// workers: 1 — deliberately serial. These tests poll a GSAP-driven camera for
// stability, so they are timing-sensitive by nature; a heavily loaded machine
// (shared CI runners, parallel sibling workers) can stall Chromium past the
// settle window and produce interleavings that are legitimate but different
// from the common case. workers: 2 measured stable on an idle dev machine
// (repeated 49/49 runs); serial trades ~2 minutes for determinism everywhere.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000, // individual tests ride 3-6s animations, some several times
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: externalBaseURL ?? 'http://localhost:4340',
    viewport: { width: 1280, height: 820 },
    trace: 'retain-on-failure',
  },
  // Muted: the sound tests play real audio, and must not come out of the owner's speakers while they run
  // (AGENTS.md, Sound). --mute-audio silences output only; pages, AudioContexts and their state are unchanged.
  // Offline: every host but this machine resolves to e2e/third-party-stub.mjs, which answers an empty 200. A slow
  // analytics script (gc.zgo.at) held `load` back and failed tests that had nothing to do with it (Dec 2026).
  projects: [{ name: 'chromium', use: { browserName: 'chromium', launchOptions: { args: ['--mute-audio', `--host-resolver-rules=MAP * 127.0.0.1:${STUB_PORT}, EXCLUDE localhost, EXCLUDE 127.0.0.1`] } } }],
  webServer: [
    { command: `node e2e/third-party-stub.mjs ${STUB_PORT}`, url: `http://127.0.0.1:${STUB_PORT}/`, reuseExistingServer: true },
    ...(externalBaseURL
      ? []
      : [{
          command: 'npm run build && npx astro preview --port 4340',
          port: 4340,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
        }]),
  ],
});
