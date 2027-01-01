import { defineConfig } from 'vite'

// The server as one plain JavaScript file, so that it runs on any recent Node.
export default defineConfig({
  ssr: { noExternal: true },
  build: { ssr: 'api/index.ts', outDir: 'dist/api', emptyOutDir: true, target: 'node20' },
})
