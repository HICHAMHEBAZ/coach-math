import { Circle, CircleCheck, Clock } from 'lucide-react'
import type { SkillStateName } from '../types'
import './SkillState.css'

const LABEL: Record<SkillStateName, string> = {
  new: 'Nouveau', learning: 'En cours', solid: 'Acquis', 'review-due': 'À réviser',
}

function Half() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 2a10 10 0 0 1 0 20z" fill="currentColor" />
    </svg>
  )
}

export function SkillState({ state }: { state: SkillStateName }) {
  return (
    <span className={`skill-state skill-${state}`}>
      {state === 'learning' ? <Half /> : state === 'solid' ? <CircleCheck size={22} aria-hidden="true" />
        : state === 'review-due' ? <Clock size={22} aria-hidden="true" /> : <Circle size={22} aria-hidden="true" />}
      {LABEL[state]}
    </span>
  )
}
