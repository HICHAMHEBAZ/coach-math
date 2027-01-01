import { expect, test } from 'vitest'
import { answer, make, S, start, stored, type Any, type App } from './fakes.ts'

const game = (c: App, ex: Any, kind: string) => c.get(`exercise/${ex.id}/game/${kind}`)
const play = async (c: App, ex: Any, kind: string, result: Any) => (await c.post(`exercise/${ex.id}/game/${kind}`, { result })).correct
const secret = (c: App, ex: Any, kind: string) => c.service.load(ex.id).data.games![kind] as Any

test('games do not reveal an unsolved exercise', async () => {
  const c = await make()
  const ex = await start(c, S)
  const last = stored(c, ex).solution.at(-1)!.slice(3, -1)
  for (const kind of ['find_mistake', 'order_steps', 'match_pairs']) expect(JSON.stringify(await game(c, ex, kind)), kind).not.toContain(last)
})

test('find the mistake, order the steps', async () => {
  const c = await make()
  const ex = await start(c, S)
  await answer(c, ex)
  const { solution } = stored(c, ex)
  const wrong = await game(c, ex, 'find_mistake')
  const { line } = secret(c, ex, 'find_mistake')
  expect(wrong.lines.flatMap((l: string, i: number) => (l === solution[i] ? [] : [i]))).toEqual([line])
  expect(await play(c, ex, 'find_mistake', { line })).toBe(true)
  expect(await play(c, ex, 'find_mistake', { line: 0 })).toBe(false)
  const mixed = await game(c, ex, 'order_steps')
  expect(mixed.lines).not.toEqual(solution)
  expect(await play(c, ex, 'order_steps', { order: solution.map((l) => mixed.lines.indexOf(l)) })).toBe(true)
  expect(await play(c, ex, 'order_steps', { order: [0, 1, 2] })).toBe(false)
})

test('match the pairs, and the boss', async () => {
  const c = await make()
  const ex = await start(c, S)
  const shown = await game(c, ex, 'match_pairs')
  expect([shown.left.length, shown.right.length]).toEqual([4, 4])
  expect(await play(c, ex, 'match_pairs', { pairs: secret(c, ex, 'match_pairs').pairs })).toBe(true)
  const boss = (await game(c, ex, 'boss')).exercises
  expect(boss.map((e: Any) => e.level)).toEqual([1, 2, 3])
  expect((await game(c, ex, 'boss')).exercises[0].id).toBe(boss[0].id)
  expect(await play(c, ex, 'boss', {})).toBe(false)
  for (const e of boss) await answer(c, e)
  expect(await play(c, ex, 'boss', {})).toBe(true)
  expect((await c.get(`exercise/${ex.id}/games`)).games).toEqual(['find_mistake', 'order_steps', 'match_pairs', 'boss'])
  expect((await game(c, ex, 'chess')).error.code).toBe('no_game')
})
