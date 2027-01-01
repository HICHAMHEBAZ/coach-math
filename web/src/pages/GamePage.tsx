import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import { Button, ButtonLink } from '../components/Button'
import { ExercisePlayer } from '../components/ExercisePlayer'
import { MathText } from '../components/MathText'
import { Notice } from '../components/Notice'
import { OrderField } from '../components/OrderField'
import { Page } from '../components/Page'
import { Skeleton } from '../components/Skeleton'
import { GAME_NAMES } from '../lib/games'
import { errorMessage, useLoad } from '../lib/hooks'
import type { Game, GameResult, GameType, GameVerdict } from '../types'
import './pages.css'

type Send = (result: GameResult) => void

function FindMistake({ lines, send, busy }: { lines: string[]; send: Send; busy: boolean }) {
  const [line, setLine] = useState<number | null>(null)
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); if (line !== null) send({ line }) }}>
      <fieldset>
        <legend className="sr-only">Quelle ligne est fausse ?</legend>
        <div className="stack-s">
          {lines.map((text, i) => (
            <label key={i} className="pick">
              <input type="radio" name="line" checked={line === i} onChange={() => setLine(i)} />
              <span><MathText text={text} /></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div><Button type="submit" variant="primary" busy={busy} disabled={line === null}>C’est cette ligne</Button></div>
    </form>
  )
}

function OrderSteps({ lines, send, busy }: { lines: string[]; send: Send; busy: boolean }) {
  const [order, setOrder] = useState(() => lines.map((_, i) => i))
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); send({ order }) }}>
      <OrderField legend="" options={lines} value={order} onChange={setOrder} />
      <div><Button type="submit" variant="primary" busy={busy}>Vérifier</Button></div>
    </form>
  )
}

function MatchPairs({ left, right, send, busy }: { left: string[]; right: string[]; send: Send; busy: boolean }) {
  const [pairs, setPairs] = useState<[number, number][]>([])
  const [picked, setPicked] = useState<number | null>(null)
  const pairOf = (side: 0 | 1, index: number) => pairs.findIndex((p) => p[side] === index)

  function chooseLeft(i: number) {
    setPairs(pairs.filter((p) => p[0] !== i))
    setPicked(picked === i ? null : i)
  }
  function chooseRight(i: number) {
    if (picked === null) return
    setPairs([...pairs.filter((p) => p[1] !== i), [picked, i]])
    setPicked(null)
  }

  const column = (side: 0 | 1, items: string[], name: string) => (
    <ul className="pairs-column" aria-label={name}>
      {items.map((text, i) => {
        const n = pairOf(side, i)
        return (
          <li key={i}>
            <button type="button" className="pair" aria-pressed={side === 0 && picked === i} data-paired={n >= 0 || undefined}
              onClick={() => (side === 0 ? chooseLeft(i) : chooseRight(i))}>
              <span><MathText text={text} /></span>
              {n >= 0 && <span className="pair-number">paire {n + 1}</span>}
            </button>
          </li>
        )
      })}
    </ul>
  )

  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); send({ pairs }) }}>
      <p className="muted small">Touche une expression à gauche, puis sa partenaire à droite.</p>
      <div className="pairs">
        {column(0, left, 'Colonne de gauche')}
        {column(1, right, 'Colonne de droite')}
      </div>
      <p className="sr-only" aria-live="polite">{pairs.length} paires sur {left.length}</p>
      <div><Button type="submit" variant="primary" busy={busy} disabled={pairs.length < left.length}>Vérifier</Button></div>
    </form>
  )
}

function Boss({ game }: { game: Extract<Game, { type: 'boss' }> }) {
  const [index, setIndex] = useState(0)
  const exercise = game.exercises[index]
  if (!exercise) return <Notice tone="success">Tu as fait les {game.exercises.length} questions du boss.</Notice>
  return (
    <>
      <p className="muted">Question {index + 1} sur {game.exercises.length}</p>
      <ExercisePlayer key={exercise.id} exercise={exercise} actions={(o) =>
        o.solved || o.solutionShown ? (
          <div><Button variant="next" onClick={() => setIndex(index + 1)}>
            {index + 1 < game.exercises.length ? 'Question suivante' : 'Terminer'}
          </Button></div>
        ) : null} />
    </>
  )
}

function Round({ id, type, game, again }: { id: string; type: GameType; game: Game; again: () => void }) {
  const [verdict, setVerdict] = useState<GameVerdict | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function send(result: GameResult) {
    setBusy(true)
    setProblem('')
    try {
      setVerdict(await api.playGame(id, type, result))
    } catch (error) {
      setProblem(errorMessage(error))
    }
    setBusy(false)
  }

  if (game.type === 'boss') return <Boss game={game} />
  const props = { send: (r: GameResult) => void send(r), busy }
  return (
    <>
      <p className="lead"><MathText text={game.prompt} /></p>
      {game.type === 'find_mistake' && <FindMistake lines={game.lines} {...props} />}
      {game.type === 'order_steps' && <OrderSteps lines={game.lines} {...props} />}
      {game.type === 'match_pairs' && <MatchPairs left={game.left} right={game.right} {...props} />}
      <div role="status" aria-live="polite">
        {verdict && (
          <Notice tone={verdict.correct ? 'success' : 'error'}>
            <p><MathText text={verdict.message} /></p>
            {verdict.explain && <p><MathText text={verdict.explain} /></p>}
          </Notice>
        )}
      </div>
      {problem && <Notice tone="error">{problem}</Notice>}
      {verdict && (
        <div className="row">
          {!verdict.correct && <Button onClick={again}>Recommencer</Button>}
          <ButtonLink to={`/exercice/${id}`} variant="next">Revenir à l’exercice</ButtonLink>
        </div>
      )}
    </>
  )
}

export function GamePage() {
  const { id = '', type = '' } = useParams()
  const game = type as GameType
  const { data, error, loading, reload } = useLoad(() => api.game(id, game), `${id}/${type}`)
  return (
    <Page title={GAME_NAMES[game] ?? 'Jeu'} back={{ to: `/exercice/${id}`, label: 'Exercice' }} wide={game === 'boss'}>
      {loading && <Skeleton lines={5} />}
      {error !== undefined && <Notice tone="error" onRetry={reload}>{errorMessage(error)}</Notice>}
      {data && <Round key={JSON.stringify(data)} id={id} type={game} game={data} again={reload} />}
    </Page>
  )
}
