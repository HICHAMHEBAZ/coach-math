import { useParams } from 'react-router-dom'
import { api } from '../api'
import { Button, ButtonLink } from '../components/Button'
import { ExercisePlayer, type Outcome } from '../components/ExercisePlayer'
import { Notice } from '../components/Notice'
import { Page } from '../components/Page'
import { Skeleton } from '../components/Skeleton'
import { GAME_NAMES } from '../lib/games'
import { errorMessage, useLoad } from '../lib/hooks'
import { useStart } from '../lib/start'
import type { AiJobs, Exercise, GameType } from '../types'
import './pages.css'

function Next({ exercise, outcome }: { exercise: Exercise; outcome: Outcome }) {
  const { start, busy, problem } = useStart()
  const games = useLoad(() => api.games(exercise.id).catch((): GameType[] => []), exercise.id)
  const { mode, skill } = exercise
  const button = (label: string, run: () => void, variant: 'next' | 'secondary' = 'next') => (
    <Button variant={variant} busy={busy !== ''} onClick={run}>{label}</Button>
  )

  if (mode === 'diagnostic') {
    return outcome.answered || outcome.solved ? (
      <>
        {problem && <Notice tone="error">{problem}</Notice>}
        <div className="row">{button('Question suivante', () => void start('diagnostic'))}</div>
      </>
    ) : null
  }
  if (!outcome.solved && !outcome.solutionShown) return null

  return (
    <div className="stack-s">
      {problem && <Notice tone="error">{problem}</Notice>}
      {!outcome.solved && <p>Maintenant, refais-en un pareil sans aide : c’est celui-là qui compte.</p>}
      <div className="row">
        {!outcome.solved ? button('Faire le même genre, seul', () => void start('twin', skill)) : (
          <>
            {mode === 'review'
              ? <ButtonLink to="/" variant="next">Revenir à Aujourd’hui</ButtonLink>
              : button('Exercice suivant', () => void start(mode === 'defi' ? 'defi' : 'practice', mode === 'defi' ? undefined : skill))}
            {button('Un autre pareil', () => void start('twin', skill), 'secondary')}
          </>
        )}
      </div>
      {outcome.solved && (games.data?.length ?? 0) > 0 && (
        <div className="stack-s">
          <h2 className="h-row">Jouer avec cet exercice</h2>
          <div className="row">
            {games.data!.map((type) => (
              <ButtonLink key={type} to={`/exercice/${exercise.id}/jeu/${type}`}>{GAME_NAMES[type]}</ButtonLink>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

const TITLE: Partial<Record<Exercise['mode'], string>> = {
  diagnostic: 'Petit test', defi: 'Défi du jour', photo: 'Ton exercice', review: 'Révision',
}

export function ExercisePage() {
  const { id = '' } = useParams()
  const { data, error, loading, reload } = useLoad(() => api.exercise(id), id)
  const state = useLoad(api.state, 'state')
  const ai: AiJobs | undefined = state.data?.ai
  const title = data ? (TITLE[data.mode] ?? data.skillTitle) : 'Exercice'

  return (
    <Page title={title} back={{ to: '/', label: 'Aujourd’hui' }} wide>
      {loading && <Skeleton lines={6} />}
      {error !== undefined && <Notice tone="error" onRetry={reload}>{errorMessage(error)}</Notice>}
      {data && <ExercisePlayer exercise={data} ai={ai} actions={(outcome) => <Next exercise={data} outcome={outcome} />} />}
    </Page>
  )
}
