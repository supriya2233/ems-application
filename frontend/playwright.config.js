import { defineConfig, devices } from '@playwright/test'

/*
 * Browser test of the 3-minute demo (README): `npm run e2e`.
 *
 * Starts its own backend and frontend on their own ports, against its
 * own database "ems_demo_e2e" (rebuilt from the demo seed on every run),
 * so it never touches "ems", "ems_demo" or a running dev server.
 * Needs MongoDB on 127.0.0.1:27017 (or set E2E_MONGO_URI).
 */
const MONGO = process.env.E2E_MONGO_URI || 'mongodb://127.0.0.1:27017/ems_demo_e2e'
const API_PORT = 5056
const WEB_PORT = 5174
const WEB = `http://localhost:${WEB_PORT}`

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // one story, in order, on one database
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // Fresh demo company, then the backend against it (e2e/start-backend.mjs).
      command: 'node e2e/start-backend.mjs',
      url: `http://localhost:${API_PORT}/api/health`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        DEMO_MONGO_URI: MONGO,
        DEMO_PORT: String(API_PORT),
        CORS_ORIGINS: WEB,
        SMTP_HOST: '',
      },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: WEB,
      timeout: 60_000,
      reuseExistingServer: false,
      env: { VITE_API_URL: `http://localhost:${API_PORT}/api` },
    },
  ],
})
