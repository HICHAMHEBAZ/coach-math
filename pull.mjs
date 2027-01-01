// Runs in Google AI Studio's build step on Publish: replaces the code with the latest main from GitHub.
// AI Studio cannot do it by itself for an app it already has.
// The repository is public, so no token is needed. If it is ever made private: add the secret GITHUB_PULL_TOKEN, a fine-grained token for this repository only, Contents: read.
// Any failure stops the build before a file is changed, so old code is never published by mistake.
import { execFileSync, execSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

const REPO = 'HICHAMHEBAZ/coach-math'
const TOKEN = 'GITHUB_PULL_TOKEN'
// Never written or removed: saved data, secrets, what npm, the build and AI Studio make
const KEEP = new Set(['data', 'dist', 'node_modules', 'metadata.json', 'version.json', 'bun.lock']) // AI Studio installs with bun
const isKept = (path) => KEEP.has(path.split('/')[0]) || (path.startsWith('.env') && path !== '.env.example')

function list(dir, skip = () => false, rel = '') {
  return readdirSync(join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    const path = rel ? `${rel}/${e.name}` : e.name
    if (skip(path)) return []
    return e.isDirectory() ? list(dir, skip, path) : [path]
  })
}

async function download(token, send) {
  let res
  try {
    // Without a token the API allows few calls per address, and a cloud build shares its address. The plain download has no such limit.
    res = await send(token ? `https://api.github.com/repos/${REPO}/tarball/refs/heads/main` : `https://codeload.github.com/${REPO}/tar.gz/refs/heads/main`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'app-pull', ...(token && { Authorization: `Bearer ${token}` }) },
      signal: AbortSignal.timeout(120_000),
    })
  } catch (e) {
    throw new Error(`could not reach GitHub (${e.cause?.code ?? e.name})`)
  }
  if (!res.ok) {
    throw new Error(`GitHub answered ${res.status}` + ([401, 403, 404].includes(res.status)
      ? `: ${token ? `${TOKEN} is wrong, expired, or cannot read ${REPO}` : `${REPO} is private or missing: add the secret ${TOKEN}`}` : ''))
  }
  return Buffer.from(await res.arrayBuffer())
}

export async function pull({ root, token = '', send = fetch, install = () => execSync('npm install --include=dev --no-audit --no-fund', { cwd: root, stdio: 'inherit' }) }) {
  // A git checkout holds someone's own work.
  if (existsSync(join(root, '.git'))) throw new Error('this is a git checkout, not overwriting it (use: npm run bundle)')
  token = token.trim()
  // checked here because fetch would repeat a malformed value in its error
  if (token && !/^\w+$/.test(token)) throw new Error(`${TOKEN} does not look like a GitHub token`)

  const archive = await download(token, send)
  const dir = mkdtempSync(join(tmpdir(), 'pull-'))
  const fresh = join(dir, 'new')
  try {
    // GitHub's archives carry the commit id in their first header.
    const sha = /comment=([0-9a-f]{40})/.exec(gunzipSync(archive).subarray(0, 1024).toString('latin1'))?.[1]
    if (!sha) throw new Error('the download does not say which commit it is')
    writeFileSync(join(dir, 'main.tar.gz'), archive)
    mkdirSync(fresh)
    execFileSync('tar', ['-xzf', '../main.tar.gz', '--strip-components=1'], { cwd: fresh, stdio: 'pipe' })
    for (const f of ['boot.mjs', 'pull.mjs', 'package.json', 'api/index.ts', 'web/index.html', 'content/skills.json']) {
      if (!existsSync(join(fresh, f))) throw new Error(`no ${f} in the download`)
    }

    // Everything is on disk and checked. Only from here on does the app's own folder change.
    const packages = () => readFileSync(join(root, 'package.json'), 'utf8')
    const before = existsSync(join(root, 'package.json')) ? packages() : ''
    const files = list(fresh, isKept)
    const wanted = new Set(files)
    // other dot-files at the top belong to the host
    const gone = list(root, isKept).filter((f) => !wanted.has(f) && !f.startsWith('.'))
    for (const f of gone) rmSync(join(root, f))
    for (const f of files) {
      mkdirSync(dirname(join(root, f)), { recursive: true })
      copyFileSync(join(fresh, f), join(root, f))
    }
    writeFileSync(join(root, 'version.json'), JSON.stringify({ commit: sha.slice(0, 7) }) + '\n')
    if (packages() !== before) install()
    console.log(`pull: the code is now main at ${sha.slice(0, 7)} (${files.length} files${gone.length ? `; removed ${gone.join(', ')}` : ''})`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  pull({ root: import.meta.dirname, token: process.env[TOKEN] }).catch((e) => {
    console.error(`pull: ${e.message}. No new code was published.`)
    process.exit(1)
  })
}
