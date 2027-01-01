import { useState } from 'react'
import { api, ApiError } from '../api'
import { Button, ButtonLink } from '../components/Button'
import { MathText } from '../components/MathText'
import { Notice } from '../components/Notice'
import { Page } from '../components/Page'
import { Skeleton } from '../components/Skeleton'
import { errorMessage, useLoad } from '../lib/hooks'
import type { AiJobs, ParentReport, Tone } from '../types'
import './pages.css'

const JOBS: [keyof AiJobs, string][] = [
  ['tutor', 'Réponses aux questions'], ['vision', 'Lecture des photos'],
  ['speech', 'Écoute de la voix'], ['tts', 'Voix du coach'],
  ['generate', 'Création de nouveaux exercices'],
]

const dollars = (v: number) => v.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })

function when(time: string): string {
  const date = new Date(time)
  return Number.isNaN(date.getTime()) ? time : date.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
}

const TONES: [Tone, string, string][] = [
  ['sarcastic', 'Sarcastique', 'Il se moque de l’erreur, jamais de lui. Il redevient doux quand ton enfant bloque ou se décourage.'],
  ['gentle', 'Doux', 'Patient, sans aucune ironie.'],
]

function ToneChoice({ now, pin }: { now: Tone; pin: string }) {
  const [tone, setTone] = useState(now)
  const [problem, setProblem] = useState('')
  async function choose(next: Tone) {
    const old = tone
    setTone(next)
    setProblem('')
    try {
      await api.setTone(next, pin)
    } catch (error) {
      setTone(old)
      setProblem(errorMessage(error))
    }
  }
  return (
    <section>
      <fieldset className="stack-s">
        <legend><h2>Ton du coach</h2></legend>
        {TONES.map(([value, label, about]) => (
          <label key={value} className="pick">
            <input type="radio" name="tone" checked={tone === value} onChange={() => void choose(value)} />
            <span>{label}<br /><span className="small muted">{about}</span></span>
          </label>
        ))}
      </fieldset>
      {problem && <Notice tone="error">{problem}</Notice>}
    </section>
  )
}

function Report({ report, ai, pin }: { report: ParentReport; ai?: AiJobs; pin: string }) {
  const { week } = report
  return (
    <>
      <section className="stack-s">
        <h2>Cette semaine</h2>
        <p>
          Jours de travail : {week.days}. Réponses : {week.attempts}. Erreurs corrigées : {week.corrected}. Révisions : {week.reviews}.
        </p>
      </section>
      <section className="stack-s">
        <h2>Acquis</h2>
        {report.learned.length === 0 ? <p className="muted">Rien d’acquis pour le moment. Il faut trois réussites seul, sur deux jours différents.</p> : (
          <ul className="rows">
            {report.learned.map((item, i) => <li key={i}>{typeof item === 'string' ? item : item.title}</li>)}
          </ul>
        )}
      </section>
      <section className="stack-s">
        <h2>Points faibles</h2>
        {report.weak.length === 0 ? <p className="muted">Aucune difficulté repérée.</p> : (
          <ul className="rows">
            {report.weak.map((w) => (
              <li key={w.skill}>
                <div className="stack-s">
                  <h3 className="h-row">{w.title}</h3>
                  {w.cause && <p>Cause probable : {w.cause.title}.</p>}
                  {w.mistakes.map((m) => (
                    <p key={m.tag} className="small muted"><MathText text={m.say} /> ({m.count} fois)</p>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="stack-s">
        <h2>Intelligence artificielle</h2>
        <p className="cost">Coût ce mois-ci : {dollars(report.cost.month)} sur {dollars(report.cost.cap)} autorisés.</p>
        {ai && (
          <ul className="rows">
            {JOBS.map(([key, label]) => (
              <li key={key}><span>{label}</span><span className={ai[key] ? 'ok' : 'muted'}>{ai[key] ? 'Activé' : 'Désactivé'}</span></li>
            ))}
          </ul>
        )}
        <div><ButtonLink to="/test-darija">Tester la darija</ButtonLink></div>
        {report.flagged.length > 0 && <Notice>Éléments signalés à relire : {report.flagged.length}.</Notice>}
      </section>
      <ToneChoice now={report.tone} pin={pin} />
      <section className="stack-s">
        <h2>Journal</h2>
        {report.log.length === 0 ? <p className="muted">Le journal est vide.</p> : (
          <ul className="rows">
            {report.log.map((entry, i) => (
              <li key={i}>
                <span className="row-text"><MathText text={entry.text} /></span>
                <span className="small muted">{when(entry.time)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

export function ParentPage() {
  const [pin, setPin] = useState('')
  const [entry, setEntry] = useState('')
  const { data, error, loading, reload } = useLoad(() => api.parent(pin), pin)
  const state = useLoad(api.state, 'state')
  const locked = error instanceof ApiError && (error.status === 401 || error.status === 403)

  return (
    <Page title="Parent">
      {loading && <Skeleton lines={6} />}
      {locked && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (entry === pin) reload(); else setPin(entry) }}>
          <div className="field">
            <label htmlFor="pin">Code parent</label>
            <input id="pin" type="password" inputMode="numeric" autoComplete="off" value={entry} onChange={(e) => setEntry(e.target.value)}
              aria-describedby={pin ? 'pin-error' : undefined} />
            {pin && <p id="pin-error" role="alert" className="answer-missing">{errorMessage(error)}</p>}
          </div>
          <div><Button type="submit" variant="primary" disabled={!entry}>Ouvrir la page parent</Button></div>
        </form>
      )}
      {error !== undefined && !locked && <Notice tone="error" onRetry={reload}>{errorMessage(error)}</Notice>}
      {data && <Report report={data} ai={state.data?.ai} pin={pin} />}
    </Page>
  )
}
