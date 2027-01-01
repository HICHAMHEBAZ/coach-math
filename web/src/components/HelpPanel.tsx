import { useEffect, useRef, useState } from 'react'
import { Square } from 'lucide-react'
import { api } from '../api'
import { errorMessage } from '../lib/hooks'
import { useTalk } from '../lib/talk'
import type { AiJobs, Hint, HintKind } from '../types'
import { Button } from './Button'
import { Listen } from './Listen'
import { MathText } from './MathText'
import { Notice } from './Notice'
import { PushToTalk } from './PushToTalk'
import { ReadAloud } from './ReadAloud'
import './HelpPanel.css'

const KIND: Record<HintKind, string> = {
  question: 'Une question pour toi', idea: 'L’idée', method: 'La méthode',
  first_line: 'La première ligne', solution: 'La solution',
}

type Talk = { you: string; reply: string }

export function HelpPanel({
  exerciseId, statement, attempts, solved, offerHint, ai, onHint,
}: {
  exerciseId: string
  statement: string
  attempts: number
  solved: boolean
  /** True right after a wrong answer: the next hint is the suggested next step. */
  offerHint: boolean
  ai?: AiJobs
  onHint?: (hint: Hint) => void
}) {
  const [hints, setHints] = useState<Hint[]>([])
  const [talk, setTalk] = useState<Talk[]>([])
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState<'hint' | 'ask' | null>(null)
  const [problem, setProblem] = useState('')
  const [sending, setSending] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const newest = useRef<HTMLLIElement>(null)
  const justAsked = useRef(false)
  const voice = useTalk({
    voice: ai?.tts === true,
    onHeard: (you) => setTalk((t) => [...t, { you, reply: '' }]),
    onSay: (text) => setTalk((t) => [...t.slice(0, -1), { ...t[t.length - 1], reply: `${t[t.length - 1].reply} ${text}`.trim() }]),
  })

  useEffect(() => {
    let live = true
    api.hints(exerciseId).then(
      (r) => live && setHints((have) => (have.length ? have : r.hints)),
      () => {},
    )
    return () => {
      live = false
    }
  }, [exerciseId])

  useEffect(() => {
    if (justAsked.current) newest.current?.focus()
    justAsked.current = false
  }, [hints])

  const tried = attempts > 0
  const talking = sending || voice.speaking
  const last = hints.at(-1)
  const done = last?.last === true

  async function nextHint() {
    setBusy('hint')
    setProblem('')
    try {
      const hint = await api.hint(exerciseId)
      justAsked.current = true
      setHints((have) => [...have, hint])
      onHint?.(hint)
    } catch (error) {
      setProblem(errorMessage(error))
    }
    setBusy(null)
  }

  async function ask(event: React.FormEvent) {
    event.preventDefault()
    const text = question.trim()
    if (!text) return box.current?.focus()
    setBusy('ask')
    setProblem('')
    try {
      const { reply } = await api.ask(exerciseId, text)
      setTalk((t) => [...t, { you: text, reply }])
      setQuestion('')
    } catch (error) {
      setProblem(errorMessage(error))
    }
    setBusy(null)
  }

  const spoken = [statement, ...(last ? [last.text, ...(last.lines ?? [])] : [])].join('. ')

  return (
    <section className="help panel stack" aria-labelledby="help-title">
      <h2 id="help-title">Aide</h2>
      <ReadAloud text={spoken} />
      {!tried && !solved && (
        <p>Essaie d’abord. Même une réponse fausse m’aide à voir où t’aider.</p>
      )}
      {hints.length > 0 && (
        <ol className="help-hints">
          {hints.map((hint, i) => (
            <li key={hint.step} ref={i === hints.length - 1 ? newest : undefined} tabIndex={-1}>
              <h3>{KIND[hint.kind]}</h3>
              <p><MathText text={hint.text} /></p>
              {hint.lines && (
                <ol className="help-lines">
                  {hint.lines.map((line, n) => <li key={n}><MathText text={line} /></li>)}
                </ol>
              )}
            </li>
          ))}
        </ol>
      )}
      {!done && !solved && (
        <Button variant={offerHint ? 'next' : 'secondary'} busy={busy === 'hint'} disabled={!tried} onClick={() => void nextHint()}>
          {last?.step === 4 ? 'Voir la solution' : hints.length ? 'Voir l’indice suivant' : 'Voir un indice'}
        </Button>
      )}
      <form className="stack-s" onSubmit={(e) => void ask(e)}>
        {talk.length > 0 && (
          <ul className="help-talk">
            {talk.map((t, i) => (
              <li key={i}>
                <p className="sr-only">Toi :</p>
                <p className="help-you" dir="auto">{t.you}</p>
                <p className="sr-only">Réponse :</p>
                {t.reply.split('\n').filter((line) => line.trim()).map((line, n) => (
                  <p key={n} dir="auto"><MathText text={line} /></p>
                ))}
                {ai?.tts && t.reply && !(talking && i === talk.length - 1) && <Listen text={t.reply} />}
              </li>
            ))}
          </ul>
        )}
        <div aria-live="polite" className="sr-only">{talking ? '' : talk.at(-1)?.reply}</div>
        <label htmlFor="help-question">Pose ta question</label>
        <textarea id="help-question" ref={box} rows={2} dir="auto" value={question} maxLength={500} disabled={!tried}
          onChange={(e) => setQuestion(e.target.value)} />
        <div className="row">
          <Button type="submit" busy={busy === 'ask'} disabled={!tried}>Envoyer</Button>
          {ai?.speech && tried && (
            <PushToTalk onStart={voice.prepare} send={async (clip) => {
              setSending(true)
              try {
                await voice.send(exerciseId, clip)
              } finally {
                setSending(false)
              }
            }} />
          )}
          {voice.speaking && (
            <Button variant="quiet" onClick={voice.stop}><Square size={20} aria-hidden="true" />Arrêter la voix</Button>
          )}
        </div>
        {ai?.speech && tried && <p className="small muted">Parle en darija : je réponds dès que tu t’arrêtes.</p>}
      </form>
      {problem && <Notice tone="error">{problem}</Notice>}
      {ai?.tutor && <p className="small muted">Tu parles à une IA. Elle peut se tromper.</p>}
    </section>
  )
}
