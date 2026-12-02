import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/visual',
  outputDir: './node_modules/.cache/visual-results',
  workers: 2,
  use: { channel: 'chrome', baseURL: 'http://127.0.0.1:46221' },
  webServer: {
    command: 'npx vite preview --host 127.0.0.1 --port 46221 --strictPort',
    url: 'http://127.0.0.1:46221',
  },
});
