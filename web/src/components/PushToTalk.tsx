import { useEffect, useRef, useState } from 'react'
import { Mic, Square } from 'lucide-react'
import { watchSpeech } from '../lib/audio'
import { errorMessage } from '../lib/hooks'
import { Button } from './Button'

const MAX_MS = 60_000 // longer recordings cost more and are heard less well

/** Records one clip and hands it over when he stops talking or taps again; the clip is never kept. */
export function PushToTalk({ send, onStart, label = 'Parler' }: {
  send: (clip: Blob) => Promise<void>
  /** Called inside the tap, before recording */
  onStart?: () => void
  label?: string
}) {
  const recorder = useRef<MediaRecorder | null>(null)
  const alive = useRef(true)
  const [status, setStatus] = useState<'idle' | 'starting' | 'recording' | 'sending'>('idle')
  const [problem, setProblem] = useState('')

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (recorder.current?.state === 'recording') recorder.current.stop()
    }
  }, [])

  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) return null

  async function start() {
    setProblem('')
    setStatus('starting')
    onStart?.()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) return stream.getTracks().forEach((t) => t.stop())
      const chunks: Blob[] = []
      const rec = new MediaRecorder(stream)
      const stop = () => rec.state === 'recording' && rec.stop()
      let silent = false
      const limit = setTimeout(stop, MAX_MS)
      const unwatch = watchSpeech(stream, (end) => {
        silent = end === 'nothing'
        stop()
      })
      rec.ondataavailable = (e) => chunks.push(e.data)
      rec.onstop = async () => {
        clearTimeout(limit)
        unwatch()
        stream.getTracks().forEach((t) => t.stop())
        if (!alive.current) return
        if (silent) {
          setProblem('Je n’ai rien entendu. Rapproche-toi du micro et réessaie.')
          return setStatus('idle')
        }
        setStatus('sending')
        try {
          await send(new Blob(chunks, { type: rec.mimeType }))
        } catch (error) {
          setProblem(errorMessage(error))
        }
        setStatus('idle')
      }
      recorder.current = rec
      rec.start()
      setStatus('recording')
    } catch {
      setStatus('idle')
      setProblem('Le micro n’est pas accessible. Autorise-le dans le navigateur ou écris ta question.')
    }
  }

  return (
    <>
      <Button busy={status === 'sending' || status === 'starting'} aria-pressed={status === 'recording'}
        onClick={() => (status === 'recording' ? recorder.current?.stop() : void start())}>
        {status === 'recording' ? <Square size={20} aria-hidden="true" /> : <Mic size={20} aria-hidden="true" />}
        {status === 'recording' ? 'Je t’écoute…' : status === 'sending' ? 'Un instant…' : label}
      </Button>
      {problem && <p role="alert" className="small">{problem}</p>}
    </>
  )
}
