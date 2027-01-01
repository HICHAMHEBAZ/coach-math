import { afterEach, expect, test, vi } from 'vitest'
import { api } from '../api'
import { endOfSpeech, NOTHING_MS, PAUSE_MS } from '../lib/audio'
import type { TalkEvent } from '../types'

/** Loudness steps of 50 ms; returns when it ended and how */
function run(...parts: [loudness: number, ms: number][]) {
  const listen = endOfSpeech()
  let now = 0
  for (const [loudness, ms] of parts) {
    for (const end = now + ms; now < end; now += 50) {
      const state = listen(loudness, now)
      if (state !== 'listening') return { state, now }
    }
  }
  return { state: 'listening', now }
}

test('stops after the pause that follows the voice', () => {
  const { state, now } = run([0.003, 500], [0.1, 1500], [0.003, 5000])
  expect(state).toBe('done')
  expect(now - 2000).toBeLessThanOrEqual(PAUSE_MS + 50)
})
test('a short hesitation does not cut him off', () => {
  expect(run([0.003, 500], [0.1, 800], [0.003, 800], [0.1, 800]).state).toBe('listening')
})
test('works in a noisy room', () => {
  expect(run([0.02, 500], [0.12, 1500], [0.02, 5000]).state).toBe('done')
})
test('works when he speaks at once', () => {
  expect(run([0.1, 1500], [0.003, 3000]).state).toBe('done')
})
test('says so when nothing is heard, and a click is not a voice', () => {
  expect(run([0.003, 1000], [0.3, 100], [0.003, NOTHING_MS])).toMatchObject({ state: 'nothing' })
})

afterEach(() => vi.unstubAllGlobals())
test('the answer is read whatever the size of the network pieces', async () => {
  const sent = [{ type: 'heard', text: 'ما فهمتش' }, { type: 'done', reply: 'شوف', by: 'ai' }]
  const bytes = new TextEncoder().encode(sent.map((e) => JSON.stringify(e) + '\n').join(''))
  vi.stubGlobal('fetch', async () => new Response(new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7))
      c.close()
    },
  })))
  const got: TalkEvent[] = []
  await api.talk('e', new Blob(['x']), (e) => got.push(e), new AbortController().signal)
  expect(got).toEqual(sent)
})
