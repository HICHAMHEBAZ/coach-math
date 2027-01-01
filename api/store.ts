// The saved data: all in memory, written through to Supabase (or to a local file) before each answer leaves.
import { mkdirSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Exercise } from './packs.ts'
import type { Result } from './tracker.ts'

export type ExerciseRow = {
  id: string
  created: string
  skill: string
  mode: string
  source: string
  template: string
  params: string
  data: { ex: Exercise; perm: Record<string, number[]>; checkable: boolean; games?: Record<string, Record<string, unknown>> }
  attempts: number
  hints: number
  solved: boolean
  last_answer: string
}
export type Rows = {
  exercises: ExerciseRow
  outcomes: { id: string; exercise: string; skill: string; day: string; time: string; result: Result; mode: string }
  attempts: { id: string; exercise: string; skill: string; day: string; time: string; correct: boolean; hints: number; mode: string }
  mistakes: { id: string; skill: string; tag: string; say: string; time: string }
  log: { id: string; time: string; kind: string; text: string }
  ai_cost: { id: string; time: string; job: string; tokens_in: number; tokens_out: number; cost: number; ms: number }
  templates: { id: string; skill: string; data: unknown }
  kv: { id: string; value: string | null }
}
export type Table = keyof Rows
export const TABLES: Table[] = ['exercises', 'outcomes', 'attempts', 'mistakes', 'log', 'ai_cost', 'templates', 'kv']
export type Data = { [T in Table]?: Rows[T][] }

export interface Backend {
  /** false when the data would not survive a restart of a hosted server */
  lasting: boolean
  load(month: string): Promise<Data>
  save(changes: Data, all: () => Data): Promise<void>
}

// Old rows that nothing reads any more stay out of memory. The database function keeps the same limits.
const KEEP = { exercises: 300, log: 500 }

let last = 0
/** Ids that sort in the order they were made */
export function newId(): string {
  last = Math.max(Date.now(), last + 1)
  return last.toString(36) + Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0')
}

export class Store {
  backend: Backend
  month: () => string
  tables = Object.fromEntries(TABLES.map((t) => [t, new Map()])) as unknown as { [T in Table]: Map<string, Rows[T]> }
  dirty = new Map<Table, Set<string>>()
  loadedAt = 0
  late = false // the last save failed; the rows wait for the next one
  onLoad = () => {}
  private loading: Promise<void> | null = null
  private saving: Promise<void> = Promise.resolve()

  constructor(backend: Backend, month: () => string) {
    this.backend = backend
    this.month = month
  }

  /** Waits for the first load, or for a reload in progress. A failed load is tried again by the next request. */
  ready(): Promise<void> {
    if (this.loading) return this.loading
    return this.loadedAt ? Promise.resolve() : this.reload()
  }

  /** Only when no other request is running, so that nobody holds an old row. */
  reload(): Promise<void> {
    if (this.dirty.size) return Promise.resolve()
    this.loading ??= this.load().finally(() => (this.loading = null))
    return this.loading
  }

  private async load() {
    const data = await this.backend.load(this.month())
    for (const t of TABLES) {
      const rows = (data[t] ?? []) as Rows[typeof t][]
      rows.sort((a, b) => (a.id < b.id ? -1 : 1))
      const kept = t in KEEP ? rows.slice(-KEEP[t as keyof typeof KEEP]) : rows
      ;(this.tables[t] as Map<string, unknown>) = new Map(kept.map((r) => [r.id, r]))
    }
    this.loadedAt = Date.now()
    this.onLoad()
  }

  rows<T extends Table>(table: T): Rows[T][] {
    return [...this.tables[table].values()]
  }

  /** Adds or changes a row */
  put<T extends Table>(table: T, row: Rows[T]) {
    this.tables[table].set(row.id, row)
    const changed = this.dirty.get(table) ?? new Set()
    this.dirty.set(table, changed.add(row.id))
  }
  add<T extends Table>(table: T, row: Omit<Rows[T], 'id'>) {
    this.put(table, { ...row, id: newId() } as Rows[T])
  }

  get = (key: string): string | null => this.tables.kv.get(key)?.value ?? null
  set(key: string, value: string | null) {
    if (this.get(key) !== value) this.put('kv', { id: key, value })
  }

  /** Writes what changed. Never throws: a failure keeps the rows for the next try and sets `late`. */
  flush(): Promise<void> {
    this.saving = this.saving.then(async () => {
      if (!this.dirty.size) return
      const sent = this.dirty
      this.dirty = new Map()
      const changes = Object.fromEntries([...sent].map(([t, ids]) =>
        [t, [...ids].map((id) => (this.tables[t] as Map<string, unknown>).get(id)).filter(Boolean)])) as Data
      try {
        await this.backend.save(changes, () => Object.fromEntries(TABLES.map((t) => [t, this.rows(t)])) as Data)
        this.late = false
      } catch (e) {
        console.error('Sauvegarde en échec :', (e as Error).message)
        this.late = true
        for (const [t, ids] of sent) this.dirty.set(t, new Set([...ids, ...(this.dirty.get(t) ?? [])]))
      }
    })
    return this.saving
  }
}

/** One JSON file, replaced in one step so that a power cut cannot leave half a file */
export function fileBackend(path: string, lasting: boolean): Backend {
  return {
    lasting,
    load: async () => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as Data : {}),
    save: async (_, all) => {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path + '.new', JSON.stringify(all()))
      renameSync(path + '.new', path)
    },
  }
}

/** Two database functions, guarded by DB_SECRET (supabase/schema.sql) */
export function supabaseBackend(db: { url: string; key: string; secret: string }, send: typeof fetch = fetch): Backend {
  const call = async (name: string, body: object): Promise<unknown> => {
    let problem = ''
    for (let i = 0; i < 2; i++) {
      try {
        const r = await send(`${db.url}/rest/v1/rpc/${name}`, {
          method: 'POST', headers: { apikey: db.key, 'content-type': 'application/json' },
          body: JSON.stringify({ secret: db.secret, ...body }), signal: AbortSignal.timeout(8000),
        })
        const answer = await r.text()
        if (r.ok) return answer ? JSON.parse(answer) : null
        problem = `HTTP ${r.status} ${answer.slice(0, 200)}`
        if (r.status < 500) break
      } catch (e) {
        problem = (e as Error).name
      }
    }
    throw new Error(`base de données : ${problem}`)
  }
  return {
    lasting: true,
    load: async (month) => (await call('maths_coach_load', { month })) as Data,
    save: async (changes) => void (await call('maths_coach_save', { changes })),
  }
}
