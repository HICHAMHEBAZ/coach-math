import { expect, test, vi } from 'vitest'
import { Store, supabaseBackend, type Data } from '../store.ts'
import { answer, make, Provider, S, start, type Any } from './fakes.ts'

/** Plays the two database functions of supabase/schema.sql, in memory */
class Database {
  tables: Record<string, Map<string, Any>> = {}
  calls: string[] = []
  down = false
  send = (async (url: Any, init: Any) => {
    const name = String(url).split('/').at(-1)!
    this.calls.push(name)
    if (this.down) return new Response('{"message":"paused"}', { status: 540 })
    const body = JSON.parse(init.body)
    if (body.secret !== 'le-secret') return new Response('{"message":"refusé"}', { status: 403 })
    if (name === 'maths_coach_load') return Response.json(Object.fromEntries(Object.entries(this.tables).map(([t, rows]) => [t, [...rows.values()]])))
    for (const [t, rows] of Object.entries(body.changes as Record<string, Any[]>)) {
      for (const r of rows) (this.tables[t] ??= new Map()).set(r.id, r)
    }
    return new Response(null, { status: 204 })
  }) as typeof fetch
}
const settings = { host: '0.0.0.0', accessCode: 'un-code-long', database: { url: 'https://db.invalid', key: 'public', secret: 'le-secret' } }
const access = { 'x-access': 'un-code-long' }
const withDb = (db: Database) => {
  const provider = new Provider()
  provider.send = db.send as Any
  return make({ provider, settings })
}

test('saved in the database before the answer leaves, and read back by another server', async () => {
  const db = new Database()
  const a = await withDb(db)
  const ex = await a.post('exercise', { skill: S, mode: 'practice' }, access)
  expect(db.tables.exercises.has(ex.id)).toBe(true)
  await a.post(`exercise/${ex.id}/answer`, { answers: { r: 'x' } }, access)
  expect(db.tables.attempts.size).toBe(1)
  const b = await withDb(db)
  expect(await b.get('exercise/' + ex.id, access)).toMatchObject({ attempts: 1, statement: ex.statement })
  // another open copy of the app sees new rows after a minute
  const later = await a.post('exercise', { skill: S, mode: 'practice' }, access)
  expect(await b.status('exercise/' + later.id, undefined, access)).toBe(404)
  b.service.store.loadedAt -= 61_000
  await b.get('state', access)
  expect(await b.status('exercise/' + later.id, undefined, access)).toBe(200)
})

test('a database that stops answering does not stop him, and the rows are sent later', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {})
  const db = new Database()
  const c = await withDb(db)
  db.down = true
  const ex = await c.post('exercise', { skill: S, mode: 'practice' }, access)
  expect(ex.statement).toBeTruthy()
  expect((await c.get('state', access)).storage).toBe('late')
  db.down = false
  expect(await c.get('state', access)).toBeTruthy()
  expect(db.tables.exercises.has(ex.id)).toBe(true)
  expect((await c.get('state', access)).storage).toBe('ok')
  // down at the start: nothing is shown as lost, the next request tries again
  db.down = true
  c.service.store.loadedAt = 0
  expect((await c.get('state', access)).error.code).toBe('storage')
  db.down = false
  expect((await c.get('state', access)).storage).toBe('ok')
  error.mockRestore()
})

test('the wrong secret is an error, not an empty start', async () => {
  const store = new Store(supabaseBackend({ url: 'https://db.invalid', key: 'k', secret: 'autre' }, new Database().send), () => '2027-01')
  await expect(store.ready()).rejects.toThrow('403')
})

test('rows changed while a save is running are saved too', async () => {
  const saved: Data[] = []
  let free = () => {}
  const store = new Store({
    lasting: true, load: async () => ({}),
    save: async (changes) => {
      saved.push(structuredClone(changes))
      if (saved.length === 1) await new Promise<void>((r) => (free = r))
    },
  }, () => '2027-01')
  await store.ready()
  store.set('a', '1')
  const first = store.flush()
  await vi.waitFor(() => expect(saved).toHaveLength(1))
  store.set('a', '2')
  const second = store.flush()
  free()
  await Promise.all([first, second])
  expect(saved.map((s) => s.kv![0].value)).toEqual(['1', '2'])
})

test('local play needs no database', async () => {
  const c = await make()
  await answer(c, await start(c, S))
  expect((await c.get('state')).storage).toBe('ok')
})
