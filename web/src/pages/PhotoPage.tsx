import { useEffect, useRef, useState } from 'react'
import { Camera, Images } from 'lucide-react'
import { api } from '../api'
import { Button, ButtonLink } from '../components/Button'
import { Cropper, type Crop } from '../components/Cropper'
import { MathInput } from '../components/MathInput'
import { MathText } from '../components/MathText'
import { Notice } from '../components/Notice'
import { Page } from '../components/Page'
import { Skeleton } from '../components/Skeleton'
import { errorMessage, useLoad } from '../lib/hooks'
import { toJpeg } from '../lib/image'
import { useStart } from '../lib/start'
import type { Exercise, GameType, PhotoReading, PhotoTask, Skill } from '../types'
import './pages.css'

const TASKS: [PhotoTask, string][] = [
  ['expand', 'Développer'], ['factor', 'Factoriser'], ['simplify', 'Simplifier'],
  ['solve', 'Résoudre'], ['compute', 'Calculer'], ['other', 'Autre chose'],
]
const START: Crop = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 }

function Picker({ onRead }: { onRead: (reading: PhotoReading) => void }) {
  const [src, setSrc] = useState('')
  const [crop, setCrop] = useState(START)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const image = useRef<HTMLImageElement>(null)

  useEffect(() => () => { if (src) URL.revokeObjectURL(src) }, [src])

  function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setProblem('')
    setCrop(START)
    setSrc(URL.createObjectURL(file))
  }

  async function send() {
    if (!image.current) return
    setBusy(true)
    setProblem('')
    try {
      onRead(await api.photo(await toJpeg(image.current, crop)))
    } catch (error) {
      setProblem(errorMessage(error))
    }
    setBusy(false)
  }

  return (
    <div className="stack">
      <p>Cadre seulement l’exercice : pas de visage, pas de nom, pas d’en-tête de l’école.</p>
      <div className="file-pick">
        <input id="take" className="sr-only file-input" type="file" accept="image/*" capture="environment" onChange={pick} />
        <label htmlFor="take" className={`btn ${src ? 'btn-secondary' : 'btn-next'}`}>
          <Camera size={22} aria-hidden="true" />Prendre une photo
        </label>
        <input id="choose" className="sr-only file-input" type="file" accept="image/*" onChange={pick} />
        <label htmlFor="choose" className="btn btn-secondary">
          <Images size={22} aria-hidden="true" />Choisir une image
        </label>
      </div>
      {src && (
        <>
          <Cropper src={src} crop={crop} onChange={setCrop} imageRef={image} />
          <div><Button variant="primary" busy={busy} onClick={() => void send()}>{busy ? 'Je lis la photo…' : 'Lire cet exercice'}</Button></div>
        </>
      )}
      {problem && <Notice tone="error">{problem}</Notice>}
    </div>
  )
}

function Confirm({ reading, skills, onDone }: { reading?: PhotoReading; skills: Skill[]; onDone: (exercise: Exercise) => void }) {
  const [statement, setStatement] = useState(reading?.statement ?? '')
  const [expression, setExpression] = useState(reading?.expression ?? '')
  const [task, setTask] = useState<PhotoTask>(TASKS.find(([t]) => t === reading?.task)?.[0] ?? 'other')
  const [skill, setSkill] = useState(reading?.skill ?? '')
  const [missing, setMissing] = useState<{ statement?: string; skill?: string }>({})
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    const errors = {
      statement: statement.trim() ? undefined : 'Écris l’énoncé de l’exercice.',
      skill: skill ? undefined : 'Choisis le chapitre de cet exercice.',
    }
    setMissing(errors)
    if (errors.statement || errors.skill) {
      document.getElementById(errors.statement ? 'statement' : 'skill')?.focus()
      return
    }
    setBusy(true)
    setProblem('')
    try {
      onDone(await api.confirmPhoto({ token: reading?.token, statement, expression: expression || undefined, task, skill }))
    } catch (error) {
      setProblem(errorMessage(error))
    }
    setBusy(false)
  }

  return (
    <form className="stack" onSubmit={(e) => void submit(e)} noValidate>
      <h2>{reading ? 'Voici ce que j’ai lu' : 'Écris ton exercice'}</h2>
      {reading && <p>Vérifie chaque signe et chaque chiffre, et corrige ce qui est faux.</p>}
      {reading && reading.doubts.length > 0 && (
        <Notice>
          <p>Je ne suis pas sûr de :</p>
          <ul className="remember">{reading.doubts.map((d, i) => <li key={i}><MathText text={d} /></li>)}</ul>
        </Notice>
      )}
      <div className="field">
        <label htmlFor="statement">Énoncé</label>
        <textarea id="statement" rows={4} value={statement} aria-describedby="statement-help" onChange={(e) => setStatement(e.target.value)} />
        <p id="statement-help" className="small muted">Les maths s’écrivent entre deux signes $, par exemple $x^2$.</p>
        {missing.statement && <p role="alert" className="answer-missing">{missing.statement}</p>}
        {statement.includes('$') && (
          <div className="preview"><span className="sr-only">Aperçu : </span><MathText text={statement} /></div>
        )}
      </div>
      <div className="field">
        <label id="expression-label" htmlFor="expression">Le calcul ou l’équation (si l’exercice en a un)</label>
        <MathInput id="expression" labelledBy="expression-label" label="Le calcul ou l’équation" value={expression} onChange={setExpression} />
      </div>
      <div className="field">
        <label htmlFor="task">Que faut-il faire ?</label>
        <select id="task" value={task} onChange={(e) => setTask(e.target.value as PhotoTask)}>
          {TASKS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="skill">Chapitre de l’exercice</label>
        <select id="skill" value={skill} onChange={(e) => setSkill(e.target.value)}>
          <option value="">Choisir…</option>
          {skills.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
        </select>
        {missing.skill && <p role="alert" className="answer-missing">{missing.skill}</p>}
      </div>
      {problem && <Notice tone="error">{problem}</Notice>}
      <div><Button type="submit" variant="primary" busy={busy}>C’est correct, continuer</Button></div>
    </form>
  )
}

function Choose({ exercise }: { exercise: Exercise }) {
  const games = useLoad(() => api.games(exercise.id).catch((): GameType[] => []), exercise.id)
  const { start, busy, problem } = useStart()
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <div className="stack">
      <h2 ref={heading} tabIndex={-1}>Que veux-tu faire ?</h2>
      <p className="lead"><MathText text={exercise.statement} /></p>
      {problem && <Notice tone="error">{problem}</Notice>}
      <div className="row">
        <ButtonLink to={`/exercice/${exercise.id}`} variant="next">M’aider</ButtonLink>
        {games.data?.[0] && <ButtonLink to={`/exercice/${exercise.id}/jeu/${games.data[0]}`}>Jouer</ButtonLink>}
        <Button busy={busy !== ''} onClick={() => void start('practice', exercise.skill)}>D’autres comme ça</Button>
      </div>
    </div>
  )
}

export function PhotoPage() {
  const { data, error, loading, reload } = useLoad(api.state, 'state')
  const [reading, setReading] = useState<PhotoReading>()
  const [typing, setTyping] = useState(false)
  const [exercise, setExercise] = useState<Exercise>()
  const vision = data?.ai.vision

  return (
    <Page title="Photo" back={{ to: '/', label: 'Aujourd’hui' }}>
      {loading && <Skeleton lines={4} />}
      {error !== undefined && <Notice tone="error" onRetry={reload}>{errorMessage(error)}</Notice>}
      {data && (exercise ? <Choose exercise={exercise} />
        : reading || typing || !vision ? (
          <>
            {!vision && <Notice>La lecture des photos n’est pas activée. Tu peux écrire l’exercice toi-même.</Notice>}
            <Confirm reading={reading} skills={data.skills} onDone={setExercise} />
            {vision && <div><Button variant="quiet" onClick={() => { setReading(undefined); setTyping(false) }}>Prendre une autre photo</Button></div>}
          </>
        ) : (
          <>
            <Picker onRead={setReading} />
            <div><Button variant="quiet" onClick={() => setTyping(true)}>Écrire l’exercice à la main</Button></div>
          </>
        ))}
    </Page>
  )
}
