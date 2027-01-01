// OpenAI-compatible HTTP client with a cost log and a monthly cap. Keys never leave this module.
import { isOpenRouter, type Job, type JobName, type Settings } from '../settings.ts'
import type { Store } from '../store.ts'

export class AIError extends Error {}
export class AIOff extends AIError {}

export type Message = { role: 'system' | 'user'; content: string | object[] }
type Usage = Record<string, number | undefined> | null | undefined
type Send = typeof fetch

// He waits for these three: the quickest host. The others: the cheapest.
const QUICK: JobName[] = ['tutor', 'speech', 'tts']
const TIMEOUT: Record<JobName, number> = { tutor: 30_000, speech: 30_000, tts: 30_000, vision: 60_000, generate: 120_000 }

export class AIClient {
  settings: Settings
  store: Store
  now: () => string
  send: Send

  constructor(settings: Settings, store: Store, now: () => string, send: Send = fetch) {
    this.settings = settings
    this.store = store
    this.now = now
    this.send = send
  }

  monthCost(): number {
    const month = this.now().slice(0, 7)
    return this.store.rows('ai_cost').reduce((sum, r) => (r.time.startsWith(month) ? sum + r.cost : sum), 0)
  }
  available = (job: JobName) => Boolean(this.settings.jobs[job]) && this.monthCost() < this.settings.capUsd

  private job(name: JobName): Job {
    if (!this.available(name)) throw new AIOff(name)
    return this.settings.jobs[name]!
  }

  private async request(name: JobName, path: string, body: object | FormData, signal?: AbortSignal): Promise<Response> {
    const job = this.job(name)
    const form = body instanceof FormData
    let problem = ''
    for (let i = 0; i < 2; i++) { // one retry
      if (signal?.aborted) break
      let r: Response
      try {
        const limit = AbortSignal.timeout(TIMEOUT[name])
        r = await this.send(job.baseUrl + path, {
          method: 'POST', body: form ? body : JSON.stringify(body), signal: signal ? AbortSignal.any([signal, limit]) : limit,
          headers: { authorization: 'Bearer ' + job.apiKey, ...(!form && { 'content-type': 'application/json' }) },
        })
      } catch (e) {
        problem = (e as Error).name
        continue
      }
      if (r.ok) return r
      await r.body?.cancel()
      problem = `HTTP ${r.status}`
      if (r.status !== 429 && r.status < 500) break
    }
    throw new AIError(problem || 'arrêt')
  }

  private record(job: JobName, tokensIn: number, tokensOut: number, cost: number, start: number) {
    this.store.add('ai_cost', { time: this.now(), job, tokens_in: tokensIn, tokens_out: tokensOut, cost, ms: Math.round(performance.now() - start) })
  }

  private recordUsage(name: JobName, usage: Usage, start: number) {
    const job = this.settings.jobs[name]!
    const tin = Number(usage?.prompt_tokens || usage?.input_tokens || 0)
    const tout = Number(usage?.completion_tokens || usage?.output_tokens || 0)
    // OpenRouter reports the real cost
    const cost = usage?.cost == null ? (tin * job.priceIn + tout * job.priceOut) / 1e6 + job.priceCall : Number(usage.cost)
    this.record(name, tin, tout, Number.isFinite(cost) ? cost : 0, start)
  }

  private async post(name: JobName, path: string, body: object | FormData): Promise<Record<string, unknown>> {
    const start = performance.now()
    const r = await this.request(name, path, body)
    let answer: unknown
    try {
      answer = await r.json()
    } catch {
      throw new AIError('réponse illisible')
    }
    if (typeof answer !== 'object' || answer === null) throw new AIError('réponse illisible')
    this.recordUsage(name, (answer as { usage?: Usage }).usage, start)
    return answer as Record<string, unknown>
  }

  /** OpenRouter only: hosts that keep no copy of the data */
  private routing(name: JobName, more: object = {}): object {
    if (!isOpenRouter(this.job(name))) return {}
    return { provider: { zdr: true, sort: QUICK.includes(name) ? 'latency' : 'price', ...more } }
  }

  private chatBody(name: JobName, messages: Message[], json: boolean): object {
    const job = this.job(name)
    return {
      model: job.model, messages, ...(json && { response_format: { type: 'json_object' } }),
      ...this.routing(name, json ? { require_parameters: true } : {}),
      // short answers: no paid hidden reasoning, and a quicker reply
      ...(isOpenRouter(job) && name !== 'generate' && { reasoning: { enabled: false } }),
    }
  }

  async chatJson(name: JobName, messages: Message[]): Promise<Record<string, unknown>> {
    const body = await this.post(name, '/chat/completions', this.chatBody(name, messages, true))
    try {
      const answer: unknown = JSON.parse((body as { choices: { message: { content: string } }[] }).choices[0].message.content)
      if (typeof answer === 'object' && answer !== null) return answer as Record<string, unknown>
    } catch { /* reported below */ }
    throw new AIError('réponse illisible')
  }

  /** The answer piece by piece, as the model writes it */
  async *chat(name: JobName, messages: Message[], signal?: AbortSignal): AsyncGenerator<string> {
    const start = performance.now()
    const r = await this.request(name, '/chat/completions', { ...this.chatBody(name, messages, false), stream: true, stream_options: { include_usage: true } }, signal)
    const decoder = new TextDecoder()
    let waiting = ''
    let written = 0
    let usage: Usage
    try {
      for await (const chunk of r.body!) {
        waiting += decoder.decode(chunk, { stream: true })
        const lines = waiting.split('\n')
        waiting = lines.pop()!
        for (const line of lines) {
          if (!line.startsWith('data:') || line.includes('[DONE]')) continue // also skips ": keep-alive" comments
          const event = JSON.parse(line.slice(5)) as { usage?: Usage; error?: unknown; choices?: { delta?: { content?: unknown } }[] }
          if (event.error) throw new AIError('coupure')
          usage = event.usage ?? usage
          const piece = event.choices?.[0]?.delta?.content
          if (typeof piece === 'string' && piece) {
            written += piece.length
            yield piece
          }
        }
      }
    } catch (e) {
      throw e instanceof AIError ? e : new AIError((e as Error).name)
    } finally {
      // stopped before the end: no usage came, so the cost is estimated (about 3 characters per token)
      this.recordUsage(name, usage ?? { prompt_tokens: Math.ceil(JSON.stringify(messages).length / 3), completion_tokens: Math.ceil(written / 3) }, start)
    }
  }

  async transcribe(audio: Uint8Array, format: string, mime: string, model = ''): Promise<string> {
    const job = this.job('speech')
    const language = this.settings.speechLanguage
    const fields = { model: model || job.model, ...(language && { language }) }
    let body: object | FormData
    if (isOpenRouter(job)) { // JSON, because the no-copy routing cannot be sent in a form
      body = { ...fields, input_audio: { data: Buffer.from(audio).toString('base64'), format }, ...this.routing('speech') }
    } else {
      body = new FormData()
      for (const [k, v] of Object.entries(fields)) (body as FormData).set(k, v)
      ;(body as FormData).set('file', new Blob([audio as Uint8Array<ArrayBuffer>], { type: mime }), 'voix.' + format)
    }
    const { text } = await this.post('speech', '/audio/transcriptions', body)
    return typeof text === 'string' ? text.trim().slice(0, 1000) : ''
  }

  /** Text to a WAV file, in memory */
  async speak(text: string, model = '', price?: [number, number], signal?: AbortSignal): Promise<Buffer> {
    const job = this.job('tts')
    const start = performance.now()
    const name = model || job.model
    const gemini = name.includes('gemini')
    const r = await this.request('tts', '/audio/speech', {
      model: name, input: text, voice: (!model && this.settings.ttsVoice) || (gemini ? 'Kore' : 'default'), response_format: 'pcm',
      ...(gemini && { instructions: 'Moroccan Darija accent, warm and calm, like a patient teacher' }),
      // Chatterbox needs to be told the language; the option name is not documented by OpenRouter (to check by ear)
      ...this.routing('tts', name.includes('chatterbox') ? { options: { deepinfra: { language: 'ar' } } } : {}),
    }, signal)
    const kind = r.headers.get('content-type') ?? ''
    let data: Buffer
    try {
      data = Buffer.from(await r.arrayBuffer())
    } catch (e) {
      throw new AIError((e as Error).name)
    }
    if (!data.length || /json|text/.test(kind)) throw new AIError('pas de son')
    const rate = Number(/rate=(\d+)/.exec(kind)?.[1] ?? 24000)
    if (data.toString('latin1', 0, 4) !== 'RIFF') data = wav(data, rate)
    // no cost is returned with audio: characters in, and about 32 tokens per second out
    const [priceIn, priceOut] = price ?? [job.priceIn, job.priceOut]
    const tokens = (data.length / (2 * rate)) * 32
    this.record('tts', text.length, Math.round(tokens), (text.length * priceIn + tokens * priceOut) / 1e6 + job.priceCall, start)
    return data
  }
}

/** A WAV header in front of raw 16-bit mono sound */
function wav(pcm: Buffer, rate: number): Buffer {
  const size = pcm.length - (pcm.length % 2)
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + size, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(size, 40)
  return Buffer.concat([head, pcm.subarray(0, size)])
}
