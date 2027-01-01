import type { ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import { Button } from './Button'
import './Notice.css'

export function Notice({
  tone = 'info', children, onRetry,
}: { tone?: 'info' | 'error' | 'success'; children: ReactNode; onRetry?: () => void }) {
  const Icon = tone === 'error' ? CircleAlert : tone === 'success' ? CircleCheck : Info
  return (
    <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <Icon aria-hidden="true" size={22} />
      <div className="notice-body">{children}</div>
      {onRetry && <Button onClick={onRetry}>Réessayer</Button>}
    </div>
  )
}
