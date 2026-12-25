import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  build: {
    // The only >500 kB chunk is the on-demand Three.js memory theater; the first-screen bundle is ~160 kB gzip.
    chunkSizeWarningLimit: 600,
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Chapter integration tests parse real ELF bytes and render large DOM trees;
    // a generous timeout keeps parallel CI runs stable.
    testTimeout: 15000,
    hookTimeout: 15000,
  },
});
