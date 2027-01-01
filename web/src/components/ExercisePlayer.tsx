import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api } from '../api'
import { readLines, writeLines } from '../lib/attempts'
import { errorMessage } from '../lib/hooks'
import type { AiJobs, Answer, Exercise, Verdict } from '../types'
import { describeAnswer } from '../lib/describe'
import { AnswerForm } from './AnswerForm'
import { Figure } from './Figure'
import { HelpPanel } from './HelpPanel'
import { MathText } from './MathText'
import { Notice } from './Notice'
import { Sheet, type Line } from './Sheet'
import './ExercisePlayer.css'

export type Outcome = { solved: boolean; solutionShown: boolean; answered: boolean }

export function ExercisePlayer({
  exercise, ai, actions,
}: { exercise: Exercise; ai?: AiJobs; actions?: (outcome: Outcome) => ReactNode }) {
  const [lines, setLines] = useState<Line[]>(() => readLines(exercise.id))
  const [attempts, setAttempts] = useState(exercise.attempts)
  const [verdict, setVerdict] = useState<Verdict | null>(null)
  const [solved, setSolved] = useState(exercise.solved)
  const [solutionShown, setSolutionShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const [round, setRound] = useState(0)
  const result = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!round) return
    result.current?.focus({ preventScroll: true })
    result.current?.scrollIntoView?.({ block: 'nearest' })
  }, [round])

  const diagnostic = exercise.mode === 'diagnostic'

  async function submit(answers: Record<string, Answer>) {
    setBusy(true)
    setProblem('')
    window.mathVirtualKeyboard?.hide()
    try {
      const next = await api.answer(exercise.id, answers)
      setVerdict(next)
      if (next.counted) {
        const added = exercise.fields.map((field, i) => {
          const outcome = next.fields[field.id]
          const correct = outcome?.correct ?? next.correct
          const note = correct ? undefined
            : outcome?.say || (outcome?.reason === 'forme' ? 'La valeur est juste, mais pas sous la forme demandée.' : undefined)
          return { id: lines.length + i, text: describeAnswer(field, answers[field.id], exercise.fields.length > 1), correct, note }
        })
        const all = [...lines, ...added]
        setLines(all)
        writeLines(exercise.id, all)
        setAttempts((n) => n + 1)
        if (next.correct) setSolved(true)
      }
      setRound((r) => r + 1)
    } catch (error) {
      setProblem(errorMessage(error))
    }
    setBusy(false)
  }

  // A diagnostic question is answered once, without help.
  const answered = diagnostic && (verdict?.counted === true || attempts > 0)
  const closed = solved || solutionShown || answered

  return (
    <div className={`player ${diagnostic || !exercise.checkable && closed ? '' : 'player-split'}`}>
      <div className="player-work">
        <div className="statement">
          <p className="lead"><MathText text={exercise.statement} /></p>
          {exercise.figure && <Figure figure={exercise.figure} />}
        </div>
        {exercise.checkable ? (
          <>
            <Sheet lines={lines} />
            <div ref={result} className="result" tabIndex={-1} role="status" aria-live="polite">
              {verdict && (
                <Notice tone={verdict.correct ? 'success' : verdict.counted ? 'error' : 'info'}>
                  <MathText text={verdict.message} />
                </Notice>
              )}
              {!verdict && solved && <Notice tone="success">Tu as déjà réussi cet exercice.</Notice>}
            </div>
            {problem && <Notice tone="error">{problem}</Notice>}
            {!solved && !answered && <AnswerForm exercise={exercise} busy={busy} onSubmit={(a) => void submit(a)} />}
          </>
        ) : (
          <Notice>Je ne peux pas vérifier ce type d’exercice. Fais-le sur ton cahier ; je peux t’aider à le comprendre.</Notice>
        )}
        {actions?.({ solved, solutionShown, answered })}
      </div>
      {!diagnostic && (
        <HelpPanel exerciseId={exercise.id} statement={exercise.statement} ai={ai}
          // Nothing can be checked on an uncheckable exercise, so help must not wait for an attempt.
          attempts={exercise.checkable ? attempts : 1} solved={solved}
          offerHint={!solved && verdict?.nextHint === true}
          onHint={(hint) => hint.kind === 'solution' && setSolutionShown(true)} />
      )}
    </div>
  )
}
