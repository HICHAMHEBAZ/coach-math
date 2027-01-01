import type {
  Answer, AppState, AskReply, DarijaPhrase, DarijaResult, DiagnosticDone, Exercise, Game, GameResult, GameType, GameVerdict,
  Hint, Lesson, Mode, ParentReport, PhotoConfirm, PhotoReading, TalkEvent, Tone, Verdict,
} from './types'

export class ApiError extends Error {
  code: string
  status: number
  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export type Transport = (path: string, init: RequestInit) => Promise<Response>

function wantsMock(): boolean {
  if (import.meta.env.VITE_MOCK === '1') return true
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('mock') === '1'
}

// Read once at load, so the mock stays on while the app navigates.
const useMock = wantsMock()
let transport: Promise<Transport> | undefined

function getTransport(): Promise<Transport> {
  transport ??= useMock
    ? import('./mock').then((m) => m.mockFetch)
    : Promise.resolve((path: string, init: RequestInit) => fetch(path, init))
  return transport
}

function fallbackMessage(status: number): string {
  if (status === 404) return 'Cette page ou cet exercice est introuvable. Reviens à Aujourd’hui et recommence.'
  if (status === 413) return 'Le fichier est trop lourd. Recadre la photo plus près de l’exercice.'
  if (status === 503) return 'Ce service n’est pas disponible pour le moment. Tu peux continuer sans lui.'
  if (status >= 500) return 'Le serveur a eu un problème. Attends un instant, puis réessaie.'
  return 'La demande a échoué. Réessaie.'
}

// The access code of a published app. Kept in this browser; a header, because cookies are blocked inside AI Studio's preview.
const CODE = 'access-code'
let accessCode = ''
try {
  accessCode = localStorage.getItem(CODE) ?? ''
} catch { /* storage blocked: asked again next time */ }
export function setAccessCode(code: string) {
  accessCode = code
  try {
    localStorage.setItem(CODE, code)
  } catch { /* kept in memory only */ }
}
export const LOCKED = 'coach-locked'

async function send(path: string, init: RequestInit): Promise<Response> {
  let res: Response
  const headers = accessCode ? { ...init.headers as Record<string, string>, 'X-Access': encodeURIComponent(accessCode) } : init.headers
  try {
    res = await (await getTransport())('/api' + path, { ...init, headers })
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new ApiError(0, 'network', 'Impossible de joindre le serveur. Vérifie que l’application est lancée, puis réessaie.')
  }
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null)
    const error = (body as { error?: { code?: string; message?: string } } | null)?.error
    if (error?.code === 'access') dispatchEvent(new Event(LOCKED))
    throw new ApiError(res.status, error?.code ?? 'http', error?.message || fallbackMessage(res.status))
  }
  return res
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await send(path, init)
  const body: unknown = await res.json().catch(() => null)
  if (body === null) throw new ApiError(res.status, 'bad_response', 'La réponse du serveur est illisible. Réessaie.')
  return body as T
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

function form(name: string, blob: Blob, filename: string): RequestInit {
  const data = new FormData()
  data.append(name, blob, filename)
  return { method: 'POST', body: data }
}

const enc = encodeURIComponent

export const api = {
  state: () => request<AppState>('/state'),
  lesson: (skill: string) => request<Lesson>(`/lesson/${enc(skill)}`),
  newExercise: (body: { skill?: string; mode: Mode }) => request<Exercise | DiagnosticDone>('/exercise', json(body)),
  exercise: (id: string) => request<Exercise>(`/exercise/${enc(id)}`),
  answer: (id: string, answers: Record<string, Answer>) => request<Verdict>(`/exercise/${enc(id)}/answer`, json({ answers })),
  hint: (id: string) => request<Hint>(`/exercise/${enc(id)}/hint`, { method: 'POST' }),
  hints: (id: string) => request<{ hints: Hint[] }>(`/exercise/${enc(id)}/hints`),
  ask: (id: string, text: string) => request<AskReply>(`/exercise/${enc(id)}/ask`, json({ text })),
  games: (id: string) => request<GameType[] | { games: GameType[] }>(`/exercise/${enc(id)}/games`)
    .then((r) => (Array.isArray(r) ? r : r.games)),
  game: (id: string, type: GameType) => request<Game>(`/exercise/${enc(id)}/game/${type}`),
  playGame: (id: string, type: GameType, result: GameResult) =>
    request<GameVerdict>(`/exercise/${enc(id)}/game/${type}`, json({ result })),
  photo: (image: Blob) => request<PhotoReading>('/photo', form('image', image, 'exercice.jpg')),
  confirmPhoto: (body: PhotoConfirm) => request<Exercise>('/photo/confirm', json(body)),
  /** A spoken question. The answer comes in pieces; each one is handed over at once. */
  talk: async (id: string, audio: Blob, onEvent: (event: TalkEvent) => void, signal: AbortSignal) => {
    const res = await send(`/exercise/${enc(id)}/talk`, { ...form('audio', audio, 'question.webm'), signal })
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
    let waiting = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      const lines = (waiting + value).split('\n')
      waiting = lines.pop()!
      for (const line of lines) onEvent(JSON.parse(line) as TalkEvent)
    }
  },
  waitingSounds: () => request<{ sounds: string[] }>('/waiting-sounds'),
  say: async (text: string): Promise<Blob> => (await send('/say', json({ text: text.slice(0, 900) }))).blob(),
  darija: () => request<{ phrases: DarijaPhrase[] }>('/darija'),
  checkDarija: (id: string, audio: Blob) =>
    request<{ results: DarijaResult[] }>(`/darija/${enc(id)}`, form('audio', audio, 'phrase.webm')),
  generateTemplates: (skill: string) =>
    request<{ accepted: number; rejected: number; reasons: string[] }>('/templates/generate', json({ skill })),
  parent: (pin: string) => request<ParentReport>('/parent', { headers: { 'X-Pin': encodeURIComponent(pin) } }),
  setTone: (tone: Tone, pin: string) =>
    request<{ tone: Tone }>('/parent/tone', { ...json({ tone }), headers: { 'Content-Type': 'application/json', 'X-Pin': encodeURIComponent(pin) } }),
}
