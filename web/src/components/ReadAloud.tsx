import { useEffect, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { textToSpeech } from '../lib/speech'
import { Button } from './Button'

/** Only voices that run on the device: remote voices would send his work to a third party. */
function localFrenchVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis?.getVoices() ?? []
  const french = voices.filter((v) => v.lang.toLowerCase().startsWith('fr') && v.localService)
  return french.find((v) => v.lang.toLowerCase() === 'fr-fr') ?? french[0]
}

export function ReadAloud({ text }: { text: string }) {
  const [voice, setVoice] = useState(localFrenchVoice)
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const refresh = () => setVoice(localFrenchVoice())
    synth.addEventListener?.('voiceschanged', refresh)
    return () => {
      synth.removeEventListener?.('voiceschanged', refresh)
      synth.cancel()
    }
  }, [])

  if (!voice) return null

  function toggle() {
    const synth = window.speechSynthesis
    synth.cancel()
    if (speaking) return setSpeaking(false)
    const utterance = new SpeechSynthesisUtterance(textToSpeech(text))
    utterance.voice = voice!
    utterance.lang = voice!.lang
    utterance.onend = utterance.onerror = () => setSpeaking(false)
    setSpeaking(true)
    synth.speak(utterance)
  }

  return (
    <Button variant="quiet" onClick={toggle}>
      {speaking ? <Square size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
      {speaking ? 'Arrêter la lecture' : 'Lire à voix haute'}
    </Button>
  )
}
