import { defineConfig } from '@playwright/test';

const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'];
/** The suite runs against real production builds: one with test hooks (4174) and the exact shipped files (4175). */
export default defineConfig({
  testDir: 'e2e', timeout: 110_000, workers: 3, fullyParallel: true, reporter: 'list', outputDir: 'test-results',
  use: { baseURL: 'http://localhost:4174', launchOptions: { args }, trace: 'off' },
  webServer: [
    { command: 'VITE_DEBUG=1 npx vite build --outDir dist-e2e --logLevel error && npx vite preview --outDir dist-e2e --port 4174 --strictPort --bypass-lock', port: 4174, reuseExistingServer: false },
    { command: 'npx vite build --logLevel error && npx vite preview --port 4175 --strictPort --bypass-lock', port: 4175, reuseExistingServer: false },
  ],
});
