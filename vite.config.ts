/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'web',
  plugins: [react()],
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  // MathLive is one large lazy chunk; it only loads with an answer field.
  build: { outDir: '../dist/web', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  test: {
    projects: [
      { extends: true, test: { name: 'web', environment: 'jsdom', include: ['src/**/*.test.{ts,tsx}'] } },
      { test: { name: 'api', root: import.meta.dirname, environment: 'node', include: ['api/tests/**/*.test.ts'] } },
    ],
  },
})
