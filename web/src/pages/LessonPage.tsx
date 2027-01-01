import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import { Button } from '../components/Button'
import { MathText } from '../components/MathText'
import { Notice } from '../components/Notice'
import { Page } from '../components/Page'
import { ReadAloud } from '../components/ReadAloud'
import { Skeleton } from '../components/Skeleton'
import { errorMessage, useLoad } from '../lib/hooks'
import { useStart } from '../lib/start'
import type { Lesson } from '../types'
import './pages.css'

function LessonBody({ lesson }: { lesson: Lesson }) {
  const [shown, setShown] = useState(0)
  const { start, busy, problem } = useStart()
  const { steps } = lesson.example

  return (
    <>
      <section className="stack">
        <h2>L’idée</h2>
        {lesson.idea.map((p, i) => <p key={i}><MathText text={p} /></p>)}
        <div><ReadAloud text={lesson.idea.join(' ')} /></div>
      </section>
      <section className="stack">
        <h2>Un exemple</h2>
        <p className="lead"><MathText text={lesson.example.statement} /></p>
        <ol className="steps" aria-live="polite">
          {steps.slice(0, shown).map((step, i) => <li key={i}><MathText text={step} /></li>)}
        </ol>
        {shown < steps.length && (
          <div>
            <Button onClick={() => setShown(shown + 1)}>{shown === 0 ? 'Voir la première étape' : 'Voir l’étape suivante'}</Button>
          </div>
        )}
      </section>
      <section className="panel stack-s">
        <h2>À retenir</h2>
        <ul className="remember">
          {lesson.remember.map((rule, i) => <li key={i}><MathText text={rule} /></li>)}
        </ul>
      </section>
      {problem && <Notice tone="error">{problem}</Notice>}
      <div>
        <Button variant="next" busy={busy !== ''} onClick={() => void start('practice', lesson.skill)}>M’exercer</Button>
      </div>
    </>
  )
}

export function LessonPage() {
  const { skill = '' } = useParams()
  const { data, error, loading, reload } = useLoad(() => api.lesson(skill), skill)
  return (
    <Page title={data?.title ?? 'Leçon'} back={{ to: '/programme', label: 'Programme' }}>
      {loading && <Skeleton lines={7} />}
      {error !== undefined && <Notice tone="error" onRetry={reload}>{errorMessage(error)}</Notice>}
      {data && <LessonBody lesson={data} />}
    </Page>
  )
}
