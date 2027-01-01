// The live voice: one audio output, sounds played one after the other without a gap.

let shared: AudioContext | undefined
/** Browsers only allow sound after a tap: call this from the tap itself. */
export function audioContext(): AudioContext {
  shared ??= new AudioContext()
  if (shared.state === 'suspended') void shared.resume()
  return shared
}

export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer

export class VoiceQueue {
  onChange: (playing: boolean) => void
  private end = 0
  private playing = new Set<AudioBufferSourceNode>()
  private turn = 0
  private order: Promise<void> = Promise.resolve()

  constructor(onChange: (playing: boolean) => void) {
    this.onChange = onChange
  }

  /** Plays a WAV file after everything already added */
  add(wav: ArrayBuffer) {
    const ctx = audioContext()
    const turn = this.turn
    const ready = ctx.decodeAudioData(wav)
    ready.catch(() => {}) // handled below, in order
    this.order = this.order.then(async () => {
      const sound = await ready.catch(() => null)
      if (!sound || turn !== this.turn) return
      const node = ctx.createBufferSource()
      node.buffer = sound
      node.connect(ctx.destination)
      this.end = Math.max(this.end, ctx.currentTime)
      node.start(this.end)
      this.end += sound.duration
      this.playing.add(node)
      node.onended = () => {
        this.playing.delete(node)
        if (!this.playing.size) this.onChange(false)
      }
      this.onChange(true)
    })
  }

  stop() {
    this.turn++
    this.end = 0
    for (const node of this.playing) {
      node.onended = null
      node.stop()
    }
    this.playing.clear()
    this.onChange(false)
  }
}

export const PAUSE_MS = 1100 // this long without a voice means he has finished
export const NOTHING_MS = 8000
const VOICE_MS = 200

/** Feed it the loudness (0 to 1) as time goes by; it says when he has finished, or said nothing. */
export function endOfSpeech() {
  let quiet = Infinity // loudness of the room: the lowest heard, slowly forgotten
  let voiced = 0
  let lastVoice = 0
  let before: number | null = null
  let start = 0
  return (loudness: number, now: number): 'listening' | 'done' | 'nothing' => {
    if (before === null) start = before = now
    const step = Math.min(now - before, 100)
    before = now
    quiet = Math.min(loudness, quiet === Infinity ? loudness : quiet * (1 + step / 10_000))
    if (loudness > Math.max(0.012, Math.min(quiet * 3, 0.06))) {
      voiced += step
      lastVoice = now
    }
    if (voiced >= VOICE_MS) return now - lastVoice >= PAUSE_MS ? 'done' : 'listening'
    return now - start >= NOTHING_MS ? 'nothing' : 'listening'
  }
}

/** Calls `then` once, when the person speaking into the stream has finished. Returns a way to stop watching. */
export function watchSpeech(stream: MediaStream, then: (end: 'done' | 'nothing') => void): () => void {
  const ctx = audioContext()
  const source = ctx.createMediaStreamSource(stream)
  const meter = ctx.createAnalyser()
  meter.fftSize = 1024
  source.connect(meter)
  const samples = new Float32Array(meter.fftSize)
  const listen = endOfSpeech()
  const timer = setInterval(() => {
    if (ctx.state !== 'running') return // no sound comes in: only the button ends the recording
    meter.getFloatTimeDomainData(samples)
    const end = listen(Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length), performance.now())
    if (end === 'listening') return
    stop()
    then(end)
  }, 50)
  const stop = () => {
    clearInterval(timer)
    source.disconnect()
  }
  return stop
}
