// The live voice: a recorded question in, then a stream of lines out (heard text, sentences, their sound).
import { AIError, AIOff } from './ai/client.ts'
import { transcribe } from './ai/speech.ts'
import { textToSpeech } from '../web/src/lib/speech.ts'
import { Problem, type Service } from './service.ts'

export type TalkEvent =
  | { type: 'heard'; text: string }
  | { type: 'say'; text: string }
  | { type: 'sound'; wav: string }
  | { type: 'done'; reply: string; by: 'ai' | 'pack' }
  | { type: 'error'; code: string; message: string }

/** Sentences are spoken as soon as they are written and checked; their sounds are made together and sent in order. */
export async function talk(service: Service, id: string, clip: { data: Buffer; type: string }, emit: (e: TalkEvent) => void, signal: AbortSignal) {
  const start = performance.now()
  const times: Record<string, number> = {}
  const mark = (what: string) => (times[what] ??= Math.round(performance.now() - start))
  const text = await transcribe(service.ai, clip.data, clip.type)
  mark('écoute')
  emit({ type: 'heard', text })
  if (!text) return emit({ type: 'error', code: 'silence', message: 'Je n’ai rien entendu. Parle plus près du micro.' })

  let sounds: Promise<void> = Promise.resolve()
  const speak = (sentence: string) => {
    if (!service.ai.available('tts')) return
    const made = service.ai.speak(textToSpeech(sentence).slice(0, 900), '', undefined, signal).catch((e: unknown) => {
      if (e instanceof AIError) return null // the text is on the screen anyway
      throw e
    })
    sounds = sounds.then(async () => {
      const wav = await made
      if (!wav || signal.aborted) return
      mark('premier son')
      emit({ type: 'sound', wav: wav.toString('base64') })
    })
  }
  const telling = service.tell(id, text, true, signal)
  try {
    for (;;) {
      const { done, value } = await telling.next()
      if (done) {
        emit({ type: 'done', ...value })
        break
      }
      mark('première phrase')
      emit({ type: 'say', text: value })
      speak(value)
    }
  } catch (e) {
    if (!(e instanceof Problem)) throw e
    emit({ type: 'error', code: e.code, message: e.message })
  }
  await sounds
  console.log('voix (ms) :', JSON.stringify(times))
}

// Said at once when he stops talking, while the real answer is being made. Made once, kept in memory.
const WAITING = ['واخا، بلاتي نشوف.', 'مم، خليني نشوف هادشي.', 'آه، سمعتك. بلاتي.']
let waiting: Promise<string[]> | null = null

export function waitingSounds(service: Service): Promise<string[]> {
  if (!service.ai.available('tts')) throw new AIOff('tts')
  waiting ??= Promise.all(WAITING.map(async (text) => (await service.ai.speak(text)).toString('base64')))
  waiting.catch(() => (waiting = null))
  return waiting
}
