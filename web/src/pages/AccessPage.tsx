import { useState } from 'react'
import { api, setAccessCode } from '../api'
import { Button } from '../components/Button'
import { Page } from '../components/Page'
import { errorMessage } from '../lib/hooks'
import './pages.css'

/** Shown when the published app asks for its access code. Entered once per device. */
export function AccessPage({ onOpen }: { onOpen: () => void }) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function open(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setProblem('')
    setAccessCode(code.trim())
    try {
      await api.state()
      onOpen()
    } catch (error) {
      setProblem(errorMessage(error))
      setBusy(false)
    }
  }

  return (
    <Page title="Entrée">
      <form className="stack" onSubmit={(e) => void open(e)}>
        <div className="field">
          <label htmlFor="access">Code d’accès</label>
          <input id="access" type="password" autoComplete="current-password" value={code} onChange={(e) => setCode(e.target.value)}
            aria-describedby={problem ? 'access-error' : 'access-note'} />
          {problem ? <p id="access-error" role="alert" className="answer-missing">{problem}</p>
            : <p id="access-note" className="small muted">Demande-le à tes parents. Tu ne l’écris qu’une fois sur cet appareil.</p>}
        </div>
        <div><Button type="submit" variant="primary" busy={busy} disabled={!code.trim()}>Entrer</Button></div>
      </form>
    </Page>
  )
}
