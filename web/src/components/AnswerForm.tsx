import { useRef, useState } from 'react'
import type { Answer, Exercise, Field } from '../types'
import { Button } from './Button'
import { ChoiceField } from './ChoiceField'
import { MathInput } from './MathInput'
import { MathText } from './MathText'
import { OrderField } from './OrderField'
import './AnswerForm.css'

type Values = Record<string, Answer>

const isText = (field: Field) => field.type === 'expression' || field.type === 'number' || field.type === 'set'

function initial(fields: Field[]): Values {
  return Object.fromEntries(
    fields.map((f) => [f.id, f.type === 'order' ? (f.options ?? []).map((_, i) => i) : isText(f) ? '' : -1]),
  )
}

export function AnswerForm({
  exercise, busy, onSubmit,
}: { exercise: Exercise; busy: boolean; onSubmit: (answers: Values) => void }) {
  const [values, setValues] = useState<Values>(() => initial(exercise.fields))
  const [missing, setMissing] = useState('')
  const current = useRef(values)
  const docked = exercise.fields.length === 1 && isText(exercise.fields[0])

  function set(id: string, value: Answer) {
    current.current = { ...current.current, [id]: value }
    setValues(current.current)
    setMissing('')
  }

  function submit() {
    if (busy) return
    const empty = exercise.fields.find((f) => {
      const v = current.current[f.id]
      return v === -1 || (typeof v === 'string' && !v.trim())
    })
    if (empty) {
      setMissing(empty.type === 'choice' ? 'Choisis une réponse avant de vérifier.' : 'Écris ta réponse avant de vérifier.')
      return
    }
    onSubmit(current.current)
  }

  return (
    <form className={`answer ${docked ? 'answer-dock' : ''}`} onSubmit={(e) => { e.preventDefault(); submit() }} noValidate>
      {exercise.fields.map((field) => {
        const name = `${exercise.id}-${field.id}`
        if (field.type === 'choice') {
          return <ChoiceField key={name} name={name} legend={field.label} options={field.options ?? []}
            value={values[field.id] as number} onChange={(v) => set(field.id, v)} />
        }
        if (field.type === 'order') {
          return <OrderField key={name} legend={field.label} options={field.options ?? []}
            value={values[field.id] as number[]} onChange={(v) => set(field.id, v)} />
        }
        const label = field.label || 'Ta réponse'
        return (
          <div key={name} className="answer-field">
            <label id={`${name}-label`} htmlFor={name} onClick={() => document.getElementById(name)?.focus()}>
              <MathText text={label} />
              {field.type === 'set' && <span className="muted small"> (sépare les solutions par un point-virgule)</span>}
            </label>
            <div className="answer-line">
              <MathInput id={name} labelledBy={`${name}-label`} label={label.replace(/\$/g, '')}
                value={values[field.id] as string} onChange={(v) => set(field.id, v)} onSubmit={submit} />
              {field.unit && <span className="answer-unit">{field.unit}</span>}
            </div>
          </div>
        )
      })}
      {missing && <p className="answer-missing" role="alert">{missing}</p>}
      <Button type="submit" variant="primary" busy={busy}>{busy ? 'Vérification…' : 'Vérifier'}</Button>
    </form>
  )
}
