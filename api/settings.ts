// Settings from the environment and the .env file. Keys stay on the server and are never printed.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

process.env.TZ ??= 'Africa/Casablanca' // a hosted server runs on UTC, and "today" must be the pupil's day

/** Folder that holds content/: the same answer from api/ and from the built dist/api/ */
function appDir(): string {
  let dir = dirname(fileURLToPath(import.meta.url))
  while (!existsSync(join(dir, 'content', 'skills.json'))) {
    if (dirname(dir) === dir) return process.cwd()
    dir = dirname(dir)
  }
  return dir
}
export const APP = appDir()
export const CONTENT = join(APP, 'content')

export const JOBS = ['generate', 'tutor', 'vision', 'speech', 'tts'] as const
export type JobName = (typeof JOBS)[number]
export type Job = {
  baseUrl: string
  apiKey: string
  model: string
  priceIn: number // USD per million input tokens
  priceOut: number
  priceCall: number // flat USD per call (transcription has no token usage)
}
type Env = Record<string, string | undefined>

const OPENROUTER = 'https://openrouter.ai/api/v1'
// Used when OPENROUTER_API_KEY is the only thing filled in: model, price in, price out, price per call.
// Prices are upper estimates, used only when the provider does not report the real cost.
const DEFAULTS: Record<JobName, [string, number, number, number]> = {
  generate: ['deepseek/deepseek-v4.1-flash-1214', 0.15, 0.6, 0],
  tutor: ['deepseek/deepseek-v4.1-flash-1214', 0.15, 0.6, 0],
  vision: ['deepseek/deepseek-v4.1-flash-1214', 0.15, 0.6, 0],
  speech: ['openai/whisper-large-v3-turbo', 0, 0, 0.001],
  tts: ['resembleai/chatterbox-multilingual', 1, 0, 0],
}
// Address and public key of the Supabase project. Neither is a secret: DB_SECRET is.
const DATABASE = { url: '', key: '' }

const LOOPBACK = ['127.0.0.1', 'localhost', '::1', '[::1]']
export const isLoopback = (host: string) => LOOPBACK.includes(host)

/** KEY=value lines, # comments, optional quotes. The real environment wins. */
export function loadEnv(path: string, env: Env) {
  if (!existsSync(path)) return
  for (const raw of readFileSync(path, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim()
    const at = line.indexOf('=')
    if (at < 1 || line.startsWith('#')) continue
    const key = line.slice(0, at).trim()
    let value = line.slice(at + 1).trim()
    if (value.length > 1 && value[0] === value.at(-1) && `"'`.includes(value[0])) value = value.slice(1, -1)
    else value = value.split(' #', 1)[0].trimEnd()
    env[key] ??= value
  }
}

const isOpenRouter = (job: Job) => job.baseUrl.includes('openrouter.ai')
export { isOpenRouter }

export function readSettings(env: Env) {
  const text = (k: string) => (env[k] ?? '').trim()
  const number = (k: string, fallback = 0) => {
    const v = Number(text(k) || fallback)
    return Number.isFinite(v) ? v : fallback
  }
  const shared = text('OPENROUTER_API_KEY')
  const jobs: Partial<Record<JobName, Job>> = {}
  for (const name of JOBS) {
    const p = name.toUpperCase() + '_'
    let [baseUrl, apiKey, model] = [text(p + 'BASE_URL').replace(/\/+$/, ''), text(p + 'API_KEY'), text(p + 'MODEL')]
    let price = [0, 0, 0]
    if (model.toLowerCase() === 'off') continue
    // the shared key is only ever sent to OpenRouter
    if (shared && !apiKey && (!baseUrl || baseUrl === OPENROUTER)) {
      ;[baseUrl, apiKey] = [OPENROUTER, shared]
      if (!model) [model, ...price] = DEFAULTS[name]
    }
    if (!baseUrl || !apiKey || !model) continue
    jobs[name] = {
      baseUrl, apiKey, model, priceIn: number(p + 'PRICE_IN', price[0]), priceOut: number(p + 'PRICE_OUT', price[1]),
      priceCall: number(p + 'PRICE_CALL', price[2]),
    }
  }
  const dbSecret = text('DB_SECRET')
  const [dbUrl, dbKey] = [text('SUPABASE_URL') || DATABASE.url, text('SUPABASE_KEY') || DATABASE.key]
  return {
    dataDir: text('DATA_DIR') || join(APP, 'data'),
    contentDir: CONTENT,
    webDist: join(APP, 'dist', 'web'),
    host: text('HOST') || '127.0.0.1',
    port: number('PORT', 8000),
    accessCode: text('ACCESS_CODE'),
    parentPin: text('PARENT_PIN'),
    capUsd: number('AI_MONTHLY_CAP_USD', 5),
    tutorLanguage: text('TUTOR_LANGUAGE').toLowerCase() === 'fr' ? 'fr' as const : 'darija' as const,
    speechLanguage: env.SPEECH_LANGUAGE === undefined ? 'ar' : text('SPEECH_LANGUAGE'), // Whisper has no Darija code; empty = let it guess
    ttsVoice: text('TTS_VOICE'),
    speechCompare: text('SPEECH_COMPARE').split(',').map((m) => m.trim()).filter(Boolean).slice(0, 3),
    database: dbSecret && dbUrl && dbKey ? { url: dbUrl.replace(/\/+$/, ''), key: dbKey, secret: dbSecret } : null,
    jobs,
  }
}
export type Settings = ReturnType<typeof readSettings>

export function fromEnvironment(): Settings {
  const env: Env = { ...process.env }
  loadEnv(join(APP, '.env'), env)
  return readSettings(env)
}
