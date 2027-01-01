import { expect, test } from 'vitest'
import * as T from '../tracker.ts'

const D = '2027-01-01'
const GRAPH = { f: [], g: ['f'], a: ['g'], b: ['g'] }
const o = (day: number, result: T.Result = 'unaided', skill = 'a'): T.Outcome => ({ skill, day: T.addDays(D, day), result })
const state = (events: T.Outcome[], day: number) => T.skillStatus(events, T.addDays(D, day))
const many = <X>(n: number, x: X) => Array.from({ length: n }, () => x)

test('new, learning, solid', () => {
  expect(state([], 0).state).toBe('new')
  expect(state([o(0, 'aided')], 0).state).toBe('learning')
  expect(state(many(4, o(0)), 0).state).toBe('learning') // three successes, but on one day
  expect(state([o(0), o(0)], 1).state).toBe('learning')
  expect(state([o(0), o(0), o(1)], 1)).toMatchObject({ state: 'solid', due: T.addDays(D, 2) })
  expect(state([...many(5, o(0, 'aided')), o(1, 'aided')], 1).successes).toBe(0)
})

test('reviews get further apart, and a failure starts again', () => {
  const events = [o(0), o(0), o(1)]
  let day = 1
  for (const gap of [1, 3, 7, 21, 21]) {
    expect(state(events, day + gap - 1).state).toBe('solid')
    day += gap
    expect(state(events, day).state).toBe('review-due')
    events.push(o(day))
  }
  events.push(o(day + 21, 'failed'))
  expect(state(events, day + 21)).toMatchObject({ state: 'learning', successes: 0 })
})

test('two failures propose the weakest prerequisite; a failed skill comes before a passed one', () => {
  const p = T.proposals(GRAPH, { a: 'A', g: 'G', f: 'F', b: 'B' }, [o(0, 'failed'), o(0, 'failed')], D)
  expect(p[0].skill).toBe('g')
  expect(p[0].reason).toContain('A')
  expect(p.length).toBeLessThanOrEqual(3)
  const q = T.proposals(GRAPH, { a: 'a', g: 'g', f: 'f', b: 'b' }, [o(0, 'unaided', 'f'), o(0, 'failed', 'b')], D)
  expect(q.slice(0, 2).map((x) => x.skill)).toEqual(['b', 'f'])
})

test('the starting test goes down after a failure and skips what a success proves', () => {
  const next = (results: Record<string, boolean>, seeds: string[]) => T.nextDiagnostic(GRAPH, new Map(Object.entries(results)), seeds)
  expect(next({}, ['a', 'b', 'f'])).toBe('a')
  expect(next({ a: false }, ['a', 'b', 'f'])).toBe('g')
  expect(next({ a: false, g: false }, ['a', 'b', 'f'])).toBe('f')
  expect(next({ a: true }, ['a', 'f', 'b'])).toBe('b')
  expect(next({ a: true, b: true }, ['a', 'f', 'b'])).toBeNull()
  expect(next(Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['k' + i, true])), ['a'])).toBeNull()
  expect(T.restrict(GRAPH, new Set(['a', 'f']))).toEqual({ f: [], a: ['f'] })
})
