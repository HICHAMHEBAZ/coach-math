import { useState } from 'react'
import { api } from '../api'
import { Notice } from '../components/Notice'
import { Page } from '../components/Page'
import { PushToTalk } from '../components/PushToTalk'
import { Skeleton } from '../components/Skeleton'
import { errorMessage, useLoad } from '../lib/hooks'
import type { DarijaResult } from '../types'
import './pages.css'

const percent = (v: number) => v.toLocaleString('fr-FR', { style: 'percent', maximumFractionDigits: 0 })

/** Read sentences aloud and see what the computer hears. Results stay on this page only. */
export function DarijaPage() {
  const { data, error, loading, reload } = useLoad(api.darija, 'darija')
  const state = useLoad(api.state, 'state')
  const [done, setDone] = useState<Record<string, DarijaResult[]>>({})
  const canListen = state.data?.ai.speech

  const totals = new Map<string, { said: number; ok: number; wrong: number }>()
  for (const result of Object.values(done).flat()) {
    const t = totals.get(result.model) ?? { said: 0, ok: 0, wrong: 0 }
    totals.set(result.model, { said: t.said + 1, ok: t.ok + Number(result.ok), wrong: t.wrong + result.wrong })
  }

  return (
    <Page title="Test de la darija" back={{ to: '/parent', label: 'Parent' }}>
      <div className="stack-l">
        <p>
          Lis chaque phrase à voix haute, comme tu parles d’habitude. L’ordinateur écrit ce qu’il entend, et vérifie
          si les mots importants y sont. Ta voix n’est pas gardée.
        </p>
        {state.data && !canListen && <Notice>L’écoute de la voix est désactivée. Ajoute la clé d’OpenRouter dans .env (ou dans les secrets d’AI Studio), puis relance l’application.</Notice>}
        {totals.size > 0 && (
          <section className="stack-s" aria-live="polite">
            <h2>Résultat</h2>
            <ul className="rows">
              {[...totals].map(([model, t]) => (
                <li key={model}>
                  <span className="row-text">{model}</span>
                  <span>{t.ok} sur {t.said} comprises, {percent(t.wrong / t.said)} de mots différents</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {loading && <Skeleton lines={6} />}
        {error !== undefined && <Notice tone="error" onRetry={reload}>{errorMessage(error)}</Notice>}
        {data && (
          <ol className="rows">
            {data.phrases.map((p) => (
              <li key={p.id}>
                <div className="row-text">
                  <p className="darija" lang="ar-MA" dir="rtl">{p.say}</p>
                  <p>{p.latin}</p>
                  <p className="small muted">{p.fr}</p>
                  {done[p.id]?.map((r) => (
                    <div key={r.model} className="heard">
                      <p className={r.ok ? 'ok' : 'not-heard'}>
                        {r.ok ? 'Compris' : <>Mots manqués : <bdi>{r.missing.join(', ')}</bdi></>}
                        {(done[p.id]?.length ?? 0) > 1 && ` (${r.model})`}
                      </p>
                      <p dir="auto">{r.heard || '(rien entendu)'}</p>
                    </div>
                  ))}
                </div>
                {canListen && (
                  <PushToTalk label={done[p.id] ? 'Recommencer' : 'Lire la phrase'} send={async (clip) => {
                    const { results } = await api.checkDarija(p.id, clip)
                    setDone((d) => ({ ...d, [p.id]: results }))
                  }} />
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Page>
  )
}
