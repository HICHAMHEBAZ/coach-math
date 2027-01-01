import { ButtonLink } from '../components/Button'
import { Page } from '../components/Page'

export function NotFoundPage() {
  return (
    <Page title="Page introuvable">
      <p>Cette adresse ne mène nulle part.</p>
      <div className="row"><ButtonLink to="/" variant="primary">Revenir à Aujourd’hui</ButtonLink></div>
    </Page>
  )
}
