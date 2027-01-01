// The server: the API under /api and the built web page for everything else.
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'
import { AIError, AIOff } from './ai/client.ts'
import { transcribe } from './ai/speech.ts'
import { imageType, readPhoto } from './ai/vision.ts'
import { score } from './darija.ts'
import { Problem, Service, type Options } from './service.ts'
import { APP, fromEnvironment, isLoopback, type Settings } from './settings.ts'
import { talk, waitingSounds } from './talk.ts'

const IMAGE_MAX = 8 * 1024 * 1024
const AUDIO_MAX = 10 * 1024 * 1024
const JSON_MAX = 256 * 1024
const CODE_MIN = 8 // shorter access codes can be guessed
const FRESH_MS = 60_000

type Obj = Record<string, unknown>
type Call = { req: IncomingMessage; res: ServerResponse; args: string[] }
type Handler = (call: Call) => unknown // an object is sent as JSON; undefined means the handler answered itself

const bad = (message = 'Demande mal formée.') => new Problem(422, 'bad_request', message)
const tooBig = () => new Problem(413, 'too_large', 'Fichier trop gros.')

/** The whole body, in memory, refused as soon as it is too long */
async function readBody(req: IncomingMessage, limit: number): Promise<Buffer<ArrayBuffer>> {
  if (Number(req.headers['content-length'] ?? 0) > limit) throw tooBig()
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req as AsyncIterable<Buffer>) {
    size += part.length
    if (size > limit) throw tooBig()
    parts.push(part)
  }
  return Buffer.concat(parts)
}

async function readJson(req: IncomingMessage): Promise<Obj> {
  try {
    const body: unknown = JSON.parse((await readBody(req, JSON_MAX)).toString('utf8'))
    if (typeof body === 'object' && body !== null && !Array.isArray(body)) return body as Obj
  } catch (e) {
    if (e instanceof Problem) throw e
  }
  throw bad()
}

async function readUpload(req: IncomingMessage, name: string, limit: number): Promise<{ data: Buffer; type: string }> {
  const body = await readBody(req, limit + 10_000)
  let file: unknown
  try {
    file = (await new Response(body, { headers: { 'content-type': req.headers['content-type'] ?? '' } }).formData()).get(name)
  } catch {
    throw bad()
  }
  if (!(file instanceof Blob)) throw bad('Fichier manquant.')
  if (file.size > limit) throw tooBig()
  if (!file.size) throw bad('Fichier vide.')
  return { data: Buffer.from(await file.arrayBuffer()), type: file.type }
}

function text(body: Obj, key: string, max = 2000, fallback?: string): string {
  const v = body[key] ?? fallback
  if (typeof v !== 'string' || v.length > max) throw bad()
  return v
}

const digest = (s: string) => createHash('sha256').update(s).digest()
const sameText = (a: string, b: string) => timingSafeEqual(digest(a), digest(b))
const header = (req: IncomingMessage, name: string) => String(req.headers[name] ?? '')
/** A code typed by a person: sent URI-encoded, because headers carry no accents */
const typed = (req: IncomingMessage, name: string) => {
  try {
    return decodeURIComponent(header(req, name))
  } catch {
    return header(req, name)
  }
}
const hostOf = (s: string) => {
  try {
    return new URL('http://' + s).hostname
  } catch {
    return ''
  }
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.png': 'image/png', '.ico': 'image/x-icon', '.wav': 'audio/wav',
}
type Page = { body: Buffer; small: Buffer | null; type: string }

export function createApp(settings: Settings, options: Options = {}): { server: Server; service: Service } {
  const service = new Service(settings, options)
  const { store } = service
  const local = isLoopback(settings.host)
  const pin = { wrong: 0, until: 0 }
  let wrongCodes: Promise<unknown> = Promise.resolve()
  let active = 0

  /** Anyone can reach a published address, so nothing there opens without the access code. */
  async function checkAccess(req: IncomingMessage) {
    const code = settings.accessCode
    if (!code && local) return
    if (code.length < CODE_MIN) {
      throw new Problem(503, 'no_code', `Le code d'accès manque ou est trop court : ajoute ACCESS_CODE (${CODE_MIN} caractères au moins) dans les secrets, puis relance.`)
    }
    const given = typed(req, 'x-access')
    if (sameText(given, code)) return
    // wrong codes wait in one line, half a second each, so that guessing takes forever
    if (given) await (wrongCodes = wrongCodes.then(() => new Promise((r) => setTimeout(r, 500))))
    throw new Problem(401, 'access', given ? "Ce n'est pas le bon code." : "Code d'accès demandé.")
  }

  /** Stops other web sites (and DNS rebinding) from using this server. */
  function checkOrigin(req: IncomingMessage) {
    const host = header(req, 'host')
    if (local && !isLoopback(hostOf(host))) throw new Problem(403, 'forbidden', 'Adresse refusée.')
    const origin = header(req, 'origin')
    if (!origin || req.method === 'GET' || req.method === 'HEAD') return
    const from = origin.replace(/^https?:\/\//, '')
    if (from !== host && !isLoopback(hostOf(from)) && from !== header(req, 'x-forwarded-host')) throw new Problem(403, 'forbidden', 'Origine refusée.')
  }

  function checkPin(req: IncomingMessage) {
    if (!settings.parentPin) return
    if (Date.now() < pin.until) throw new Problem(429, 'locked', "Trop d'essais. Attends une minute.")
    const given = typed(req, 'x-pin')
    if (!sameText(given, settings.parentPin)) {
      if (given && ++pin.wrong >= 5) Object.assign(pin, { wrong: 0, until: Date.now() + 60_000 })
      throw new Problem(401, 'pin', 'Code parent demandé.')
    }
    pin.wrong = 0
  }

  const need = (job: 'vision' | 'speech' | 'tts') => {
    if (!service.ai.available(job)) throw new AIOff(job)
  }

  const routes: [string, RegExp, Handler][] = ([
    ['GET', 'state', async () => {
      // the preview and the published app share one database: see what the other one wrote
      if (active === 1 && settings.database && Date.now() - store.loadedAt > FRESH_MS) await store.reload()
      return service.state()
    }],
    ['GET', 'lesson/:', ({ args }) => service.lesson(args[0])],
    ['POST', 'exercise', async ({ req }) => {
      const body = await readJson(req)
      return service.newExercise(text(body, 'skill', 60, '') || null, text(body, 'mode', 20, 'practice'))
    }],
    ['GET', 'exercise/:', ({ args }) => service.view(args[0])],
    ['POST', 'exercise/:/answer', async ({ req, args }) => {
      const { answers } = await readJson(req)
      if (typeof answers !== 'object' || answers === null) throw bad()
      return service.answer(args[0], answers as Obj)
    }],
    ['POST', 'exercise/:/hint', ({ args }) => service.hint(args[0])],
    ['GET', 'exercise/:/hints', ({ args }) => service.hints(args[0])],
    ['POST', 'exercise/:/ask', async ({ req, args }) => service.ask(args[0], text(await readJson(req), 'text'))],
    ['POST', 'exercise/:/talk', async ({ req, res, args }) => {
      need('speech')
      service.load(args[0])
      const clip = await readUpload(req, 'audio', AUDIO_MAX)
      const gone = new AbortController()
      res.on('close', () => gone.abort())
      await talk(service, args[0], clip, (event) => {
        if (!res.headersSent) res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' })
        res.write(JSON.stringify(event) + '\n')
      }, gone.signal)
      await store.flush()
      res.end()
    }],
    ['GET', 'waiting-sounds', async () => ({ sounds: await waitingSounds(service) })],
    ['GET', 'exercise/:/games', ({ args }) => service.gameList(args[0])],
    ['GET', 'exercise/:/game/:', ({ args }) => service.game(args[0], args[1])],
    ['POST', 'exercise/:/game/:', async ({ req, args }) => service.play(args[0], args[1], (await readJson(req)).result)],
    ['POST', 'photo', async ({ req }) => {
      need('vision')
      const { data } = await readUpload(req, 'image', IMAGE_MAX)
      const type = imageType(data)
      if (!type) throw new Problem(415, 'bad_type', 'Envoie une photo JPEG, PNG ou WebP.')
      const found = await readPhoto(service.ai, data, type, service.titles)
      service.log('photo', 'Photo lue : ' + found.statement)
      return { token: randomUUID(), ...found }
    }],
    ['POST', 'photo/confirm', async ({ req }) => {
      const body = await readJson(req)
      return service.confirmPhoto({
        statement: text(body, 'statement', 20_000), expression: text(body, 'expression', 2000, ''), task: text(body, 'task', 20), skill: text(body, 'skill', 60),
      })
    }],
    ['POST', 'say', async ({ req, res }) => { // the sound is not kept
      const said = text(await readJson(req), 'text', 900)
      if (!said) throw bad()
      const sound = await service.ai.speak(said)
      await store.flush()
      res.writeHead(200, { 'content-type': 'audio/wav', 'cache-control': 'no-store', 'content-length': sound.length }).end(sound)
    }],
    ['GET', 'darija', () => ({ phrases: service.phrases.map(({ id, say, latin, fr }) => ({ id, say, latin, fr })) })],
    ['POST', 'darija/:', async ({ req, args }) => { // one sentence read aloud, scored with each listening model; nothing is stored
      const phrase = service.phrases.find((p) => p.id === args[0])
      if (!phrase) throw new Problem(404, 'not_found', 'Phrase inconnue.')
      need('speech')
      const { data, type } = await readUpload(req, 'audio', AUDIO_MAX)
      const main = settings.jobs.speech!.model
      const results: Obj[] = []
      for (const model of new Set([main, ...settings.speechCompare])) {
        try {
          results.push({ model, ...score(phrase, await transcribe(service.ai, data, type, model)) })
        } catch (e) {
          // a model used for comparison may fail without spoiling the test
          if (!(e instanceof AIError) || e instanceof AIOff || model === main) throw e
        }
      }
      return { results }
    }],
    ['POST', 'templates/generate', async ({ req }) => service.generate(text(await readJson(req), 'skill', 60))],
    ['GET', 'parent', ({ req }) => {
      checkPin(req)
      return service.parent()
    }],
    ['POST', 'parent/tone', async ({ req }) => {
      checkPin(req)
      return service.setTone((await readJson(req)).tone)
    }],
  ] as [string, string, Handler][]).map(([method, path, run]) => [method, new RegExp(`^/api/${path.replaceAll(':', '([^/]+)')}$`), run])

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    checkOrigin(req)
    await checkAccess(req)
    const route = routes.find(([method, pattern]) => method === req.method && pattern.test(path))
    if (!route) throw new Problem(404, 'not_found', 'Introuvable.')
    let args: string[]
    try {
      args = route[1].exec(path)!.slice(1).map(decodeURIComponent)
    } catch {
      throw bad()
    }
    await store.ready().catch((e: Error) => {
      console.error('Chargement en échec :', e.message)
      throw new Problem(503, 'storage', 'La sauvegarde ne répond pas. Réessaie dans un instant.')
    })
    active++
    try {
      const answer = await route[2]({ req, res, args })
      if (answer === undefined) return
      // saved before the answer leaves: a hosted server may be paused right after
      await store.flush()
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(answer))
    } finally {
      active--
    }
  }

  function fail(res: ServerResponse, e: unknown) {
    const p = e instanceof Problem ? e
      : e instanceof AIOff ? new Problem(503, 'ai_off', "Cette fonction d'IA n'est pas activée (ou le budget du mois est atteint).")
        : e instanceof AIError ? new Problem(502, 'ai_error', "L'IA ne répond pas bien. Réessaie, ou continue sans elle.")
          : new Problem(500, 'server', 'Le serveur a eu un problème. Réessaie.')
    if (p.status === 500) console.error(e)
    else if (e instanceof AIError && !(e instanceof AIOff)) console.error('IA :', e.message)
    const error = { code: p.code, message: p.message }
    if (res.headersSent) return void res.end(JSON.stringify({ type: 'error', ...error }) + '\n')
    res.writeHead(p.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      .end(JSON.stringify({ error }))
  }

  const pages = new Map<string, Page>()
  const dist = resolve(settings.webDist)
  function page(req: IncomingMessage, res: ServerResponse, path: string) {
    let file = resolve(join(dist, path))
    if (!file.startsWith(dist + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(dist, 'index.html')
    if (!existsSync(file)) return void res.writeHead(503, { 'content-type': 'text/plain; charset=utf-8' }).end('Page pas encore construite : npm run bundle')
    const ready = !local && pages.get(file)
    let p: Page
    if (ready) p = ready
    else {
      const body = readFileSync(file)
      const type = TYPES[extname(file)] ?? 'application/octet-stream'
      p = { body, type, small: /text|json|svg|ttf/.test(type) ? gzipSync(body) : null }
      pages.set(file, p)
    }
    const small = p.small && header(req, 'accept-encoding').includes('gzip')
    res.writeHead(200, {
      'content-type': p.type, vary: 'accept-encoding', ...(small && { 'content-encoding': 'gzip' }),
      'cache-control': file.startsWith(join(dist, 'assets') + sep) ? 'public, max-age=31536000, immutable' : 'no-cache',
    }).end(req.method === 'HEAD' ? undefined : small ? p.small : p.body)
  }

  const version = join(APP, 'version.json')
  const server = createServer(async (req, res) => {
    res.setHeader('x-content-type-options', 'nosniff')
    res.setHeader('referrer-policy', 'no-referrer')
    try {
      const path = (req.url ?? '/').split('?')[0]
      if (path === '/api' || path.startsWith('/api/')) return await api(req, res, path)
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new Problem(405, 'method', 'Demande impossible.')
      if (path === '/version.json') {
        return void res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(existsSync(version) ? readFileSync(version) : '{}')
      }
      let clean = ''
      try {
        clean = decodeURIComponent(path)
      } catch { /* the front page */ }
      page(req, res, clean.includes('\0') ? '' : clean)
    } catch (e) {
      fail(res, e)
    }
  })
  return { server, service }
}

/** Starts the server with the settings of this computer or host. */
export function start() {
  const settings = fromEnvironment()
  const { server, service } = createApp(settings)
  server.listen(settings.port, settings.host, () => {
    console.log(`Coach de maths : http://${isLoopback(settings.host) ? 'localhost' : settings.host}:${settings.port}`)
    console.log('Sauvegarde :', settings.database ? 'Supabase' : service.store.backend.lasting ? settings.dataDir : 'AUCUNE (ajoute DB_SECRET)')
    if (!isLoopback(settings.host) && settings.accessCode.length < CODE_MIN) console.log(`ACCESS_CODE manque ou est trop court (${CODE_MIN} caractères au moins) : l'application reste fermée.`)
    service.store.ready().catch((e: Error) => console.error('Chargement en échec :', e.message))
  })
  server.on('error', (e: NodeJS.ErrnoException) => {
    console.error(e.code === 'EADDRINUSE' ? `Le port ${settings.port} est déjà pris : l'application tourne sans doute déjà.` : e.message)
    process.exit(1)
  })
  return server
}
