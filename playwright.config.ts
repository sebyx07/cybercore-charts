// Visual regression of the demo site (built from the library sources).
//
// Baselines are rendered in the official Playwright image so CI and every machine get the same
// pixels: always run through scripts/visual.sh, never a bare `playwright test` on the host.
//
//   bun run build:demo && bun run test:visual            compare against the baselines
//   bun run build:demo && bun run test:visual:update     accept the new rendering
import { defineConfig, devices } from '@playwright/test';

const PORT = 4329;
const RUN = process.env['VISUAL_RUN'] ?? 'all';

export default defineConfig({
  testDir: './tests/visual',
  // The two halves can run at the same time: each keeps its own results.
  outputDir: `test-results/${RUN}`,
  snapshotPathTemplate: '{testDir}/__snapshots__/{testFilePath}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: 0,
  reporter: process.env['CI']
    ? [['github'], ['html', { open: 'never', outputFolder: `playwright-report/${RUN}` }]]
    : 'list',
  updateSnapshots: 'none',
  use: {
    baseURL: `http://localhost:${PORT}/cybercore-charts/`,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    // The charts honour prefers-reduced-motion: no entry animations mid-screenshot.
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      // The screenshots, and every new spec file: scripts/visual.sh runs this
      // project as one half and the two below as the other, so no file is in neither.
      name: 'pages',
      testIgnore: 'behaviour.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'behaviour',
      testMatch: 'behaviour.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      // Safari's engine loads, scrolls and focuses in its own order, and sends other events for a
      // tap. No screenshots here.
      name: 'webkit',
      testMatch: 'behaviour.spec.ts',
      use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `node_modules/.bin/vite preview --config demo/vite.config.ts --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/cybercore-charts/`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
  timeout: 60_000,
  expect: {
    timeout: 30_000,
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      // Two runs in the pinned image differ by up to 290 pixels, on the pages with
      // the most charts. A ratio would not do: 0.1% of a tall page is a whole
      // sentence, and --update-snapshots leaves a baseline alone that is within it.
      threshold: 0.01,
      maxDiffPixels: 600,
    },
  },
});
