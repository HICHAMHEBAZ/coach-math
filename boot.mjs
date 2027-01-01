// npm start. Builds the app when needed, then starts the server.
// Google AI Studio runs it with no argument (port 3000, open to the outside); start.cmd adds --local (this computer only, port 8000).
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
if (!process.argv.includes('--local')) {
  // Forced: AI Studio copies .env.example into the published app, and a HOST from there hides it from Google's start-up check.
  process.env.HOST = '0.0.0.0'
  process.env.PORT ||= '3000'
}

const entry = join(root, 'dist', 'api', 'index.js')
const newest = (path) => {
  const info = statSync(path)
  return info.isDirectory() ? Math.max(0, ...readdirSync(path).map((name) => newest(join(path, name)))) : info.mtimeMs
}
const changed = () => {
  const built = statSync(entry).mtimeMs
  return ['api', 'web/index.html', 'web/src', 'web/public', 'package.json'].some((p) => newest(join(root, p)) > built)
}
// K_SERVICE: the published app on Cloud Run, already built by Publish
if (!existsSync(entry) || (!process.env.K_SERVICE && changed())) {
  console.log('Construction de l’application...')
  for (const config of [[], ['--config', 'vite.api.config.ts']]) {
    execFileSync(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', ...config], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
  }
}
await import('./dist/api/index.js')
