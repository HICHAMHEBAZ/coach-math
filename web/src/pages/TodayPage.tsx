import { useLocation } from 'react-router-dom'
import { api } from '../api'
import { Button } from '../components/Button'
import { Notice } from '../components/Notice'
import { Page } from '../components/Page'
import { Skeleton } from '../components/Skeleton'
import { errorMessage, useLoad } from '../lib/hooks'
import { useStart } from '../lib/start'
import type { DiagnosticDone, Proposal } from '../types'
import './pages.css'

const VERB: Record<string, string> = {
  practice: 'S’exercer', review: 'Réviser', defi: 'Relever le défi', diagnostic: 'Commencer',
  twin: 'Faire seul', photo: 'Reprendre',
}

export function TodayPage() {
  const { data, error, loading, reload } = useLoad(api.state, 'state')
  const { start, busy, problem } = useStart()
  const summary = (useLocation().state as { summary?: DiagnosticDone['summary'] } | null)?.summary
  const is = (p: Proposal) => busy === `${p.mode}:${p.skill}`

  return (
    <Page title="Aujourd’hui">
      {loading && <Skeleton lines={5} />}
      {error !== undefined && <Notice tone="error" onRetry={reload}>{errorMessage(error)}</Notice>}
      {problem && <Notice tone="error">{problem}</Notice>}
      {data?.storage === 'late' && <Notice tone="error">Ton travail n’a pas encore été sauvegardé. Je réessaie tout seul ; garde l’application ouverte.</Notice>}
      {data?.storage === 'temporary' && <Notice>Essai sans sauvegarde : ce que tu fais ici sera perdu au prochain redémarrage.</Notice>}
      {summary && (
        <section className="stack-s">
          <h2>Le petit test est fini</h2>
          <ul className="rows">
            {summary.map((item) => (
              <li key={item.skill}>
                <span>{item.title}</span>
                <span className={item.ok ? 'ok' : 'muted'}>{item.ok ? 'Réussi' : 'À travailler'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data?.today.kind === 'diagnostic' && (
        <section className="panel stack">
          <h2>Un petit test pour commencer</h2>
          <p>Quelques questions courtes, sans note. Elles servent à choisir par quoi commencer. Si tu ne sais pas, réponds quand même.</p>
          <div>
            <Button variant="next" busy={busy === 'diagnostic:'} onClick={() => void start('diagnostic')}>Commencer le petit test</Button>
          </div>
        </section>
      )}
      {data?.today.kind === 'normal' && (
        <>
          {data.today.proposals.length === 0 ? (
            <p>Rien de prévu pour le moment. Choisis une compétence dans le programme.</p>
          ) : (
            <section className="panel stack">
              <h2>{data.today.proposals[0].title}</h2>
              <p className="muted">{data.today.proposals[0].reason}</p>
              <div>
                <Button variant="next" busy={is(data.today.proposals[0])}
                  onClick={() => void start(data.today.proposals[0].mode, data.today.proposals[0].skill)}>
                  {VERB[data.today.proposals[0].mode]}
                </Button>
              </div>
            </section>
          )}
          {data.today.proposals.length > 1 && (
            <section className="stack-s">
              <h2>Ou bien</h2>
              <ul className="rows">
                {data.today.proposals.slice(1).map((p) => (
                  <li key={`${p.mode}${p.skill}`}>
                    <div className="row-text">
                      <p>{p.title}</p>
                      <p className="small muted">{p.reason}</p>
                    </div>
                    <Button busy={is(p)} onClick={() => void start(p.mode, p.skill)} aria-label={`${VERB[p.mode]} : ${p.title}`}>
                      {VERB[p.mode]}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <ul className="rows">
            <li>
              <div className="row-text">
                <h2 className="h-row">Le défi du jour</h2>
                <p className="small muted">Un mélange de ce que tu connais, un cran plus difficile.</p>
              </div>
              <Button busy={busy === 'defi:'} onClick={() => void start('defi')}>Relever le défi</Button>
            </li>
            <li>
              <div className="row-text">
                <h2 className="h-row">Révisions</h2>
                <p className="small muted">
                  {data.today.reviews === 0 ? 'Rien à réviser aujourd’hui.'
                    : data.today.reviews === 1 ? '1 compétence à réviser.' : `${data.today.reviews} compétences à réviser.`}
                </p>
              </div>
              {data.today.reviews > 0 && (
                <Button busy={busy === 'review:'} onClick={() => void start('review')}>Réviser</Button>
              )}
            </li>
          </ul>
        </>
      )}
    </Page>
  )
}
