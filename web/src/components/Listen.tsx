import { useEffect, useRef, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { api } from '../api'
import { errorMessage } from '../lib/hooks'
import { textToSpeech } from '../lib/speech'
import { Button } from './Button'

/** Reads the coach's answer with the AI voice. Only the coach's text is sent, never the pupil's. */
export function Listen({ text }: { text: string }) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const url = useRef('')
  const alive = useRef(true)
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing'>('idle')
  const [problem, setProblem] = useState('')

  async function play() {
    setProblem('')
    try {
      if (!url.current) {
        setStatus('loading')
        const clip = await api.say(textToSpeech(text))
        if (!alive.current) return
        url.current = URL.createObjectURL(clip)
      }
      const player = new Audio(url.current)
      audio.current = player
      player.onended = () => setStatus('idle')
      setStatus('playing')
      await player.play()
    } catch (error) {
      setStatus('idle')
      if (!(error instanceof DOMException)) setProblem(errorMessage(error))
    }
  }

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      audio.current?.pause()
      if (url.current) URL.revokeObjectURL(url.current)
      url.current = ''
    }
  }, [])

  function stop() {
    audio.current?.pause()
    setStatus('idle')
  }

  return (
    <div>
      <Button variant="quiet" busy={status === 'loading'} onClick={() => (status === 'playing' ? stop() : void play())}>
        {status === 'playing' ? <Square size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        {status === 'playing' ? 'Arrêter' : status === 'loading' ? 'Je prépare la voix…' : 'Écouter la réponse'}
      </Button>
      {problem && <p role="alert" className="small">{problem}</p>}
    </div>
  )
}
