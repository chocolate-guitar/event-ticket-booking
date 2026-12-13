/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Fixed zone for the tests, so date maths is exact on every machine (no daylight saving).
process.env.TZ = 'Asia/Kolkata';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Forward API calls to the backend so the browser sees a single origin (no CORS in dev).
    proxy: { '/api': 'http://localhost:3000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    env: { VITE_SEARCH_DEBOUNCE_MS: '10' },
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/test/**', 'src/**/*.test.{ts,tsx}'],
      reporter: ['text', 'html', 'json-summary'],
      // The target is 80% for meaningful logic (CLAUDE.md); the gate sits a little above it.
      thresholds: { statements: 90, branches: 85, functions: 90, lines: 90 },
    },
  },
});
