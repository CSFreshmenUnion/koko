import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['apps/**/*.{test,spec}.{ts,tsx}'],
    coverage: { reporter: ['text', 'html'], include: ['apps/web/src/**/*.{ts,tsx}'] },
  },
});
