// Small content set and a real server on a free port. No network: the AI provider is a function.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { onTestFinished } from 'vitest'
import { stringify } from 'yaml'
import { createApp } from '../main.ts'
import { canonicalInput } from '../packs.ts'
import { Rng } from '../rng.ts'
import { readSettings, type Settings } from '../settings.ts'

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Any = any

const LESSON = { idea: ['Une idée.'], example: { statement: 'Calcule $1+1$.', steps: ['$1+1=2$'] }, remember: ['Règle.'] }
export const S = '3AC-C01.2'

export const template = (skill: string, n: number, level: number): Any => ({
  id: `${skill}-t${n}`, level, params: { a: { range: [2, 9] }, b: { range: [11, 29] } }, statement: 'Développe : $<<a>>(x+<<b>>)$',
  fields: [{ id: 'r', label: 'Réponse', type: 'expression', answer: 'expand(a*(x+b))', form: 'expanded',
    mistakes: [{ when: 'a*x+b', tag: 'distribuer', say: 'Distribue partout.' }] }],
  hints: { question: 'Que fait le facteur ?', idea: 'Distributivité.', method: 'Multiplie chaque terme.', first_line: String.raw`$<<a>> \times x + <<a>> \times <<b>>$` },
  solution: ['$<<a>>(x+<<b>>)$', String.raw`$= <<a>> \times x + <<a>> \times <<b>>$`, '$= <<expand(a*(x+b))>>$'],
})

export const choiceTemplate = (skill: string): Any => ({
  ...template(skill, 9, 1), id: `${skill}-c`, statement: 'Choisis le double de $<<a>>$.',
  fields: [{ id: 'c', label: '', type: 'choice', answer: '1', options: ['<<a>>', '<<2*a>>', '<<3*a>>'], mistakes: [{ when: 0, tag: 'simple', say: 'Double !' }] },
    { id: 'o', label: 'Ordre', type: 'order', options: ['un', 'deux', 'trois'] }],
})

const GRAPH = { '1AC-F01': [], '2AC-F03': ['1AC-F01'], '3AC-C01.1': ['2AC-F03'], '3AC-C01.2': ['3AC-C01.1'] }

export const folder = () => mkdtempSync(join(tmpdir(), 'coach-'))

export function content(extra: Record<string, Any[]> = {}): string {
  const path = folder()
  mkdirSync(join(path, 'packs'))
  const skills = Object.entries(GRAPH).map(([id, prerequisites]) => ({ id, title: 'T ' + id, chapter: 'C', prerequisites }))
  writeFileSync(join(path, 'skills.json'), JSON.stringify({ chapters: [{ id: 'C', title: 'C' }], skills }))
  for (const skill of ['1AC-F01', '3AC-C01.1', S]) { // 2AC-F03 has no pack on purpose
    const templates = [...[1, 2, 3].map((n) => template(skill, n, n)), ...(extra[skill] ?? [])]
    writeFileSync(join(path, 'packs', `${skill}.yaml`), stringify({ skill, lesson: LESSON, templates }))
  }
  return path
}

/** A provider that speaks like OpenRouter. `reply` may be a list: the pieces of a streamed answer. */
export class Provider {
  requests: { path: string; body: Any; raw: string }[] = []
  reply: string | string[] = 'Essaie encore.'
  heard = 'bonjour'
  status = 200
  usage: Any = { prompt_tokens: 1000, completion_tokens: 1000 }
  sound: () => Response = () => new Response(Buffer.alloc(48000), { headers: { 'content-type': 'audio/pcm;rate=24000' } })
  broken = false

  send = async (url: Any, init: Any): Promise<Response> => {
    if (this.broken) throw new TypeError('fetch failed')
    const { pathname } = new URL(url)
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    this.requests.push({ path: pathname, body, raw: typeof init.body === 'string' ? init.body : '' })
    if (this.status !== 200) return new Response('{}', { status: this.status })
    if (pathname.endsWith('/transcriptions')) return Response.json({ text: this.heard })
    if (pathname.endsWith('/speech')) return this.sound()
    const pieces = [this.reply].flat()
    if (!body.stream) return Response.json({ choices: [{ message: { content: pieces.join('') } }], usage: this.usage })
    const lines = [': OPENROUTER PROCESSING', ...pieces.map((content) => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] })),
      'data: ' + JSON.stringify({ choices: [], usage: this.usage }), 'data: [DONE]']
    return new Response(lines.join('\n\n') + '\n\n')
  }
}

export type Options = { ai?: boolean; content?: string; settings?: Partial<Settings>; provider?: Provider }

export async function make({ ai, settings, provider = new Provider(), ...rest }: Options = {}) {
  const job = { baseUrl: 'https://ai.invalid/v1', apiKey: 'sk-SECRET', model: 'm', priceIn: 1, priceOut: 1, priceCall: 0 }
  const clock = { now: new Date(2027, 0, 1, 10) }
  const { server, service } = createApp({
    ...readSettings({}), dataDir: join(folder(), 'data'), contentDir: rest.content ?? content(), webDist: join(folder(), 'dist'),
    jobs: ai ? { generate: job, tutor: job, vision: job, speech: job } : {}, ...settings,
  }, { clock: () => clock.now, rng: new Rng(1), send: provider.send as typeof fetch })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  onTestFinished(() => void (server.closeAllConnections(), server.close()))
  await service.store.ready()
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const call = (path: string, init?: RequestInit) => fetch(base + path, init)
  return {
    service, clock, provider, call, base,
    get: async (path: string, headers?: Record<string, string>): Promise<Any> => (await call('/api/' + path, { headers })).json(),
    post: async (path: string, body?: unknown, headers?: Record<string, string>): Promise<Any> =>
      (await call('/api/' + path, { method: 'POST', body: JSON.stringify(body ?? {}), headers })).json(),
    status: async (path: string, body?: unknown, headers?: Record<string, string>) =>
      (await call('/api/' + path, body === undefined ? { headers } : { method: 'POST', body: JSON.stringify(body), headers })).status,
    upload: (path: string, name: string, data: Uint8Array | string, type: string) => {
      const form = new FormData()
      form.set(name, new Blob([data as BlobPart], { type }), 'fichier')
      return call('/api/' + path, { method: 'POST', body: form })
    },
  }
}
export type App = Awaited<ReturnType<typeof make>>

/** The stored exercise, with its answers */
export const stored = (c: App, ex: Any) => c.service.load(ex.id).data.ex

/** The correct answers, in the SHOWN order */
export function right(c: App, ex: Any): Record<string, Any> {
  const { ex: full, perm } = c.service.load(ex.id).data
  return Object.fromEntries(full.fields.map((f) => {
    const v = canonicalInput(f) as Any
    const order = perm[f.id]
    return [f.id, !order ? v : Array.isArray(v) ? v.map((i) => order.indexOf(i)) : order.indexOf(v)]
  }))
}
export const answer = (c: App, ex: Any, answers?: Any) => c.post(`exercise/${ex.id}/answer`, { answers: answers ?? right(c, ex) })
export const start = (c: App, skill: string | null = null, mode = 'practice') => c.post('exercise', { skill, mode })
/** An exercise with one wrong answer: help is open */
export async function tried(c: App) {
  const ex = await start(c, S)
  await answer(c, ex, { r: 'x' })
  return ex
}
export const ask = (c: App, ex: Any, text = 'aide-moi') => c.post(`exercise/${ex.id}/ask`, { text })
