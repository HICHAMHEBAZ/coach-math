import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { ApiError } from '../api'
import { HelpPanel } from '../components/HelpPanel'
import type { TalkEvent } from '../types'

const mocks = vi.hoisted(() => ({
  events: [] as unknown[], played: [] as string[], problems: [] as unknown[],
}))
vi.mock('../api', async (original) => ({
  ...(await original<typeof import('../api')>()),
  api: {
    hints: async () => ({ hints: [] }),
    ask: async () => ({ reply: 'شوف', by: 'ai' }),
    waitingSounds: async () => ({ sounds: [btoa('attends')] }),
    talk: async (_id: string, _clip: Blob, onEvent: (e: TalkEvent) => void) => {
      for (const event of mocks.events) onEvent(event as TalkEvent)
    },
  },
}))
vi.mock('../lib/audio', () => ({
  audioContext: () => {},
  fromBase64: (text: string) => new TextEncoder().encode(atob(text)).buffer,
  VoiceQueue: class {
    add(wav: ArrayBuffer) { mocks.played.push(new TextDecoder().decode(wav)) }
    stop() {}
  },
}))
vi.mock('../components/PushToTalk', () => ({
  PushToTalk: (p: { send: (clip: Blob) => Promise<void>; onStart: () => void }) => (
    <>
      <button type="button" onClick={p.onStart}>micro</button>
      <button type="button" onClick={() => void p.send(new Blob()).catch((e) => mocks.problems.push(e))}>fin</button>
    </>
  ),
}))
afterEach(() => {
  cleanup()
  mocks.events = []
  mocks.played = []
  mocks.problems = []
})
const panel = () => render(<HelpPanel exerciseId="e" statement="" attempts={1} solved={false} offerHint={false}
  ai={{ tutor: true, vision: false, speech: true, generate: false, tts: true }} />)

test('a spoken question is answered aloud, sentence by sentence, without pressing Envoyer', async () => {
  mocks.events = [
    { type: 'heard', text: 'ما فهمتش' },
    { type: 'say', text: 'un' }, { type: 'sound', wav: btoa('voix 1') },
    { type: 'say', text: 'deux' }, { type: 'sound', wav: btoa('voix 2') },
    { type: 'done', reply: 'un deux', by: 'ai' },
  ]
  panel()
  fireEvent.click(screen.getByText('micro'))
  await new Promise((done) => setTimeout(done))
  fireEvent.click(screen.getByText('fin'))
  await screen.findByText('ما فهمتش')
  await vi.waitFor(() => expect(screen.getAllByText('un deux').length).toBeGreaterThan(0))
  expect(mocks.played).toEqual(['attends', 'voix 1', 'voix 2'])
})

test('a typed question is not read aloud by itself', async () => {
  panel()
  fireEvent.change(screen.getByLabelText('Pose ta question'), { target: { value: 'pourquoi ?' } })
  fireEvent.click(screen.getByText('Envoyer'))
  await screen.findByText('pourquoi ?')
  expect(mocks.played).toEqual([])
  expect(screen.getByText('Écouter la réponse')).toBeTruthy()
})

test('a problem in the middle of the answer reaches the microphone button', async () => {
  mocks.events = [{ type: 'error', code: 'silence', message: 'Je n’ai rien entendu.' }]
  panel()
  fireEvent.click(screen.getByText('fin'))
  await vi.waitFor(() => expect(mocks.problems).toHaveLength(1))
  expect((mocks.problems[0] as ApiError).message).toBe('Je n’ai rien entendu.')
})
