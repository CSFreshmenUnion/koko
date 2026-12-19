import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    // DOM interaction suites are CPU-heavy; bound concurrency to avoid timing out
    // unfinished user events and leaking them into the next test on small hosts.
    maxWorkers: 2,
    testTimeout: 30_000,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['apps/**/*.{test,spec}.{ts,tsx}'],
    coverage: { reporter: ['text', 'html'], include: ['apps/web/src/**/*.{ts,tsx}'] },
  },
});
