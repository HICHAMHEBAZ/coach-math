import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { CONTENT } from '../settings.ts'
import { answer, choiceTemplate, content, folder, make, right, S, start, stored, tried, type Any } from './fakes.ts'

const SECRET_KEYS = ['answer', 'answers', 'mistakes', 'hints', 'solution', 'when', 'say', 'params', 'form', 'perm']
const keys = (v: unknown): string[] =>
  Array.isArray(v) ? v.flatMap(keys) : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [k, ...keys(x)]) : []

test('an exercise leaves the server without its answers', async () => {
  const c = await make()
  const ex = await start(c, S)
  const full = stored(c, ex)
  for (const shown of [ex, await c.get('exercise/' + ex.id)]) {
    expect(keys(shown).filter((k) => SECRET_KEYS.includes(k))).toEqual([])
    const text = JSON.stringify(shown)
    for (const hidden of [String(full.fields[0].answer), ...full.solution.slice(1), ...Object.values(full.hints)]) expect(text).not.toContain(hidden)
  }
})

test('an unreadable answer does not count, and help waits for an attempt', async () => {
  const c = await make()
  const ex = await start(c, S)
  expect((await c.post(`exercise/${ex.id}/hint`)).error.code).toBe('attempt_first')
  expect(await c.status(`exercise/${ex.id}/ask`, { text: 'aide' })).toBe(409)
  for (const bad of [{ r: '(((' }, {}]) expect(await answer(c, ex, bad)).toMatchObject({ counted: false, correct: false })
  expect((await c.get('exercise/' + ex.id)).attempts).toBe(0)
  expect((await answer(c, ex, { r: 'x' })).counted).toBe(true)
  expect((await c.post(`exercise/${ex.id}/hint`)).step).toBe(1)
})

test('mistake, hint ladder, then a twin exercise', async () => {
  const c = await make()
  const ex = await start(c, S)
  const { a, b } = stored(c, ex).params as Any
  const wrong = await answer(c, ex, { r: `${a}x+${b}` })
  expect(wrong.fields.r.say).toBe('Distribue partout.')
  expect(wrong.nextHint).toBe(true)
  const steps: Any[] = []
  for (let i = 0; i < 6; i++) steps.push(await c.post(`exercise/${ex.id}/hint`))
  expect(steps.map((s) => s.step)).toEqual([1, 2, 3, 4, 5, 5])
  expect(steps[3].lines).toBeUndefined()
  expect(steps[4].lines.length && steps[4].last).toBeTruthy()
  expect((await c.get(`exercise/${ex.id}/hints`)).hints).toHaveLength(5)
  const twin = await start(c, S)
  expect(twin.mode).toBe('twin')
  expect(stored(c, twin).template_id).toBe(stored(c, ex).template_id)
  expect(twin.statement).not.toBe(ex.statement)
  expect((await start(c, S)).mode).toBe('practice')
})

test('solid after two days, then a review', async () => {
  const c = await make()
  const nextDay = () => (c.clock.now = new Date(c.clock.now.getTime() + 86_400_000))
  for (let i = 0; i < 2; i++) expect((await answer(c, await start(c, S))).state).toBe('learning')
  nextDay()
  expect((await answer(c, await start(c, S))).state).toBe('solid')
  nextDay()
  const state = await c.get('state')
  expect(state.today.reviews).toBe(1)
  expect(state.today.proposals[0].mode).toBe('review')
  expect((await start(c, null, 'review')).skill).toBe(S)
})

test('no draw is repeated', async () => {
  const c = await make()
  const seen = new Set()
  for (let i = 0; i < 20; i++) seen.add((await start(c, S)).statement)
  expect(seen.size).toBe(20)
})

test('choices and orders are mapped back', async () => {
  const c = await make({ content: content({ [S]: [choiceTemplate(S)] }) })
  const ex: Any = c.service.keep(c.service.draw(S, c.service.packs.templates(S).filter((t) => t.id.endsWith('-c'))), 'practice')
  const [fc, fo] = ex.fields
  const a = Number((stored(c, ex).params as Any).a)
  expect([...fo.options].sort()).toEqual(['deux', 'trois', 'un'])
  expect(fo.options).not.toEqual(['un', 'deux', 'trois'])
  const good = right(c, ex)
  expect(fc.options[good.c]).toBe(String(2 * a))
  expect(good.o.map((i: number) => fo.options[i])).toEqual(['un', 'deux', 'trois'])
  const wrong = await answer(c, ex, { c: fc.options.indexOf(String(a)), o: good.o })
  expect(wrong.fields.c.say).toBe('Double !')
  expect(wrong.fields.o.correct).toBe(true)
  expect((await answer(c, ex, good)).correct).toBe(true)
})

test('the starting test is short, skips missing packs and can be skipped', async () => {
  const c = await make()
  const state = await c.get('state')
  expect(state.today.kind).toBe('diagnostic')
  expect(state.skills.map((s: Any) => s.id)).not.toContain('2AC-F03')
  const asked: string[] = []
  let item: Any
  for (let i = 0; i < 20; i++) {
    item = await start(c, null, 'diagnostic')
    if (item.done) break
    expect((await start(c, null, 'diagnostic')).id).toBe(item.id) // the waiting one is kept
    asked.push(item.skill)
    await answer(c, item, { r: 'x' })
  }
  expect(item.done).toBe(true)
  expect(asked.slice(0, 2)).toEqual([S, '3AC-C01.1']) // a failure leads to the prerequisite
  expect((await c.get('state')).today.kind).toBe('normal')
  const other = await make()
  await start(other, S)
  expect((await other.get('state')).today.kind).toBe('normal')
})

test('an exercise typed from a photo works without AI', async () => {
  const c = await make()
  const confirm = (expression: string, task: string) => c.post('photo/confirm', { statement: 'Exercice', expression, task, skill: S })
  const solve = await confirm('2x+3=11', 'solve')
  expect(solve).toMatchObject({ checkable: true, source: 'photo' })
  expect(solve.fields[0].type).toBe('set')
  expect((await answer(c, solve, { r: 'x=4' })).correct).toBe(true)
  for (const [task, expression, good, bad] of [
    ['expand', '(x+2)^2', 'x^2+4x+4', '(x+2)^2'], ['factor', 'x^2-9', '(x-3)(x+3)', 'x^2-9'],
    ['compute', '\\frac{1}{2}+\\frac{1}{3}', '\\frac{5}{6}', '\\frac12+\\frac13'], ['simplify', '\\sqrt{12}', '2\\sqrt{3}', '\\sqrt{12}'],
  ]) {
    const ex = await confirm(expression, task)
    expect(ex.checkable, task).toBe(true)
    expect((await answer(c, ex, { r: bad })).correct, task).toBe(false)
    expect((await answer(c, ex, { r: good })).correct, task).toBe(true)
  }
  const other = await c.post('photo/confirm', { statement: 'Démontre.', task: 'other', skill: S })
  expect(other).toMatchObject({ checkable: false, fields: [] })
  expect(await c.status(`exercise/${other.id}/hint`, {})).toBe(200)
  expect((await answer(c, other, {})).counted).toBe(false)
})

test('parent page: code, lock, report and tone', async () => {
  const c = await make({ settings: { parentPin: '4321' } })
  const ex = await start(c, S)
  const { a, b } = stored(c, ex).params as Any
  await answer(c, ex, { r: `${a}x+${b}` })
  expect(await c.status('parent')).toBe(401)
  const pin = { 'x-pin': '4321' }
  const report = await c.get('parent', pin)
  expect(report.weak[0].mistakes[0]).toEqual({ tag: 'distribuer', say: 'Distribue partout.', count: 1 })
  expect(report.tone).toBe('sarcastic')
  expect(await c.status('parent/tone', { tone: 'gentle' })).toBe(401)
  expect(await c.post('parent/tone', { tone: 'gentle' }, pin)).toEqual({ tone: 'gentle' })
  expect(await c.status('parent/tone', { tone: 'mean' }, pin)).toBe(422)
  expect((await c.get('parent', pin)).tone).toBe('gentle')
  for (let i = 0; i < 5; i++) expect(await c.status('parent', undefined, { 'x-pin': '0000' })).toBe(401)
  expect(await c.status('parent', undefined, pin)).toBe(429)
})

/** Raw request: fetch does not let a page choose its Host or keep ".." in a path */
const raw = (base: string, path: string, headers = {}) => new Promise<{ status: number; text: string }>((done) => {
  const url = new URL(base)
  request({ host: url.hostname, port: url.port, path, headers }, (r) => {
    let text = ''
    r.on('data', (d) => (text += d)).on('end', () => done({ status: r.statusCode!, text }))
  }).end()
})

test('errors, other sites and files', async () => {
  const root = folder()
  const dist = join(root, 'dist')
  mkdirSync(join(dist, 'assets'), { recursive: true })
  writeFileSync(join(dist, 'index.html'), '<html>app</html>')
  writeFileSync(join(dist, 'assets', 'a.js'), 'x'.repeat(2000))
  writeFileSync(join(root, 'secret.txt'), 'no')
  const c = await make({ settings: { webDist: dist } })
  for (const path of ['/parent', '/../secret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/%00', '/%zz']) {
    expect((await raw(c.base, path)).text, path).toBe('<html>app</html>')
  }
  const js = await c.call('/assets/a.js')
  expect(js.headers.get('content-encoding')).toBe('gzip')
  expect(js.headers.get('cache-control')).toContain('immutable')
  expect((await c.get('nothing')).error.code).toBe('not_found')
  expect(await c.status('exercise/zzz')).toBe(404)
  expect((await c.post('exercise', { mode: 'x' })).error.code).toBe('bad_request')
  expect(await c.status('exercise', [1])).toBe(422)
  expect(await c.status('exercise', {}, { origin: 'https://evil.example' })).toBe(403)
  expect((await raw(c.base, '/api/state', { host: 'evil.example' })).status).toBe(403)
  expect((await c.get('lesson/' + S)).remember).toEqual(['Règle.'])
  expect(await c.status('lesson/2AC-F03')).toBe(404)
})

test('a published address stays closed without the access code', async () => {
  const closed = await make({ settings: { host: '0.0.0.0' } })
  expect((await closed.get('state')).error.code).toBe('no_code')
  const short = await make({ settings: { host: '0.0.0.0', accessCode: 'court' } })
  expect((await short.get('state', { 'x-access': 'court' })).error.code).toBe('no_code')
  const c = await make({ settings: { host: '0.0.0.0', accessCode: 'clé-très-longue' } })
  expect((await c.get('state')).error.code).toBe('access')
  const t = performance.now()
  const wrong = await Promise.all([1, 2].map(() => c.status('state', undefined, { 'x-access': 'nope' })))
  expect(wrong).toEqual([401, 401])
  expect(performance.now() - t).toBeGreaterThan(900) // one after the other, half a second each
  expect((await c.get('state', { 'x-access': encodeURIComponent('clé-très-longue') })).storage).toBe('temporary')
})

test('what he did is still there after a restart', async () => {
  const dataDir = join(folder(), 'data')
  const a = await make({ settings: { dataDir } })
  const ex = await tried(a)
  const b = await make({ settings: { dataDir } })
  expect(await b.get('exercise/' + ex.id)).toMatchObject({ attempts: 1, statement: ex.statement })
  expect(await b.get('state')).toMatchObject({ storage: 'ok', week: { attempts: 1 } })
})

test.runIf(existsSync(join(CONTENT, 'packs')) && readdirSync(join(CONTENT, 'packs')).length)('every real template runs through the server', async () => {
  const c = await make({ content: CONTENT })
  let count = 0
  for (const skill of Object.keys(c.service.graph)) {
    for (const t of c.service.packs.templates(skill)) {
      const ex = c.service.keep(c.service.draw(skill, [t]), 'practice')
      expect(keys(ex).filter((k) => SECRET_KEYS.includes(k)), t.id).toEqual([])
      expect(c.service.answer(ex.id, right(c, ex)).correct, t.id).toBe(true)
      count++
    }
  }
  expect(count).toBeGreaterThan(100)
}, 60_000)
