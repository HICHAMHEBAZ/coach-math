import { useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api'
import { audioContext, fromBase64, VoiceQueue } from './audio'

// Short Darija clips ("wait, let me see"), fetched once per visit
let waiting: ArrayBuffer[] = []
let fetching: Promise<void> | undefined
const fetchWaiting = () => {
  fetching ??= api.waitingSounds().then(({ sounds }) => void (waiting = sounds.map(fromBase64)), () => void (fetching = undefined))
}

/** A spoken question: what was heard and the answer are given as they arrive, and the voice plays by itself. */
export function useTalk({ voice, onHeard, onSay }: { voice: boolean; onHeard: (text: string) => void; onSay: (text: string) => void }) {
  const [speaking, setSpeaking] = useState(false)
  const queue = useRef<VoiceQueue | null>(null)
  const current = useRef<AbortController | null>(null)

  const stop = () => {
    current.current?.abort()
    queue.current?.stop()
  }
  useEffect(() => stop, [])

  /** Inside the tap on the microphone: opens the sound output and stops the previous answer */
  function prepare() {
    audioContext()
    queue.current ??= new VoiceQueue(setSpeaking)
    stop()
    if (voice) fetchWaiting()
  }

  async function send(exerciseId: string, clip: Blob) {
    const control = (current.current = new AbortController())
    if (waiting.length) queue.current?.add(waiting[Math.floor(Math.random() * waiting.length)].slice(0))
    try {
      await api.talk(exerciseId, clip, (event) => {
        if (control.signal.aborted) return
        if (event.type === 'heard') {
          if (event.text) onHeard(event.text)
        } else if (event.type === 'say') onSay(event.text)
        else if (event.type === 'sound') queue.current?.add(fromBase64(event.wav))
        else if (event.type === 'error') throw new ApiError(200, event.code, event.message)
      }, control.signal)
    } catch (error) {
      if (!control.signal.aborted) throw error
    }
  }
  return { speaking, prepare, send, stop }
}
