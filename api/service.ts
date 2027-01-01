// Exercise lifecycle: choose, draw, show, check, help; state for the pupil and the parent.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AIClient, AIError, AIOff } from './ai/client.ts'
import { generate } from './ai/generate.ts'
import * as tutor from './ai/tutor.ts'
import { loadPhrases } from './darija.ts'
import * as games from './games.ts'
import { check, type Verdict } from './maths/check.ts'
import { draw, loadPacks, parseTemplate, type Exercise, type Template } from './packs.ts'
import * as photo from './photo.ts'
import { Rng } from './rng.ts'
import { isLoopback, JOBS, type Settings } from './settings.ts'
import { fileBackend, newId, Store, supabaseBackend, type ExerciseRow } from './store.ts'
import * as tracker from './tracker.ts'

const STEPS = ['question', 'idea', 'method', 'first_line', 'solution'] as const
const SEEDS = ['2AC-F04', '3AC-C02.1', '3AC-C05.1', '3AC-C04.1', '3AC-C06.2', '3AC-C09.1', '3AC-C01.2', '3AC-C08.1',
  '1AC-F03', '1AC-F02', '2AC-F03', '3AC-C07.1']
const MODES = ['practice', 'review', 'defi', 'diagnostic', 'twin']

export class Problem extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}
const notFound = (what: string) => new Problem(404, 'not_found', what)
const bad = (what: string) => new Problem(422, 'bad_request', what)

type Skill = { id: string; title: string; chapter: string; prerequisites: string[] }
export type Options = { clock?: () => Date; rng?: Rng; send?: typeof fetch }
export type Reply = { reply: string; by: 'ai' | 'pack' }

const two = (n: number) => String(n).padStart(2, '0')
const paramsKey = (params: object) => JSON.stringify(Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1)))
const minBy = <T>(list: T[], of: (item: T) => number) => {
  const best = Math.min(...list.map(of))
  return list.filter((item) => of(item) === best)
}

export class Service {
  settings: Settings
  store: Store
  ai: AIClient
  clock: () => Date
  rng: Rng
  phrases
  chapters: { id: string; title: string }[]
  skills: Map<string, Skill>
  titles: Record<string, string>
  packs
  graph: tracker.Graph

  constructor(settings: Settings, { clock = () => new Date(), rng = new Rng(), send = fetch }: Options = {}) {
    this.settings = settings
    this.clock = clock
    this.rng = rng
    const backend = settings.database ? supabaseBackend(settings.database, send)
      : fileBackend(join(settings.dataDir, 'coach.json'), isLoopback(settings.host))
    this.store = new Store(backend, () => this.now().slice(0, 7))
    this.store.onLoad = () => this.addSavedTemplates()
    this.ai = new AIClient(settings, this.store, () => this.now(), send)
    this.phrases = loadPhrases(settings.contentDir)
    const data = JSON.parse(readFileSync(join(settings.contentDir, 'skills.json'), 'utf8')) as { chapters: { id: string; title: string }[]; skills: Skill[] }
    this.chapters = data.chapters
    this.skills = new Map(data.skills.map((s) => [s.id, s]))
    this.titles = Object.fromEntries(data.skills.map((s) => [s.id, s.title]))
    this.packs = loadPacks(join(settings.contentDir, 'packs'))
    const full = Object.fromEntries(data.skills.map((s) => [s.id, s.prerequisites]))
    this.graph = tracker.restrict(full, new Set(Object.keys(full).filter((k) => this.packs.templates(k).length)))
  }

  /** Exercises written by the AI and accepted earlier */
  private addSavedTemplates() {
    for (const row of this.store.rows('templates')) {
      const pack = this.packs.get(row.skill)
      if (!pack || this.packs.template(row.id)) continue
      try {
        pack.templates.push(parseTemplate(row.data, row.skill))
      } catch { /* written for older rules: left out */ }
    }
  }

  // ---------------------------------------------------------------- helpers

  now(): string {
    const d = this.clock()
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
  }
  today = () => this.now().slice(0, 10)
  log = (kind: string, text: string) => this.store.add('log', { time: this.now(), kind, text: text.slice(0, 2000) })
  statuses = () => tracker.statuses(this.graph, this.store.rows('outcomes'), this.today())
  skillState = (skill: string) => tracker.skillStatus(this.store.rows('outcomes').filter((o) => o.skill === skill), this.today()).state
  aiFlags = () => Object.fromEntries(JOBS.map((j) => [j, this.ai.available(j)]))
  tone = (): tutor.Tone => (this.store.get('tone') === 'gentle' ? 'gentle' : 'sarcastic')
  setTone(tone: unknown) {
    if (tone !== 'gentle' && tone !== 'sarcastic') throw bad('Ton inconnu.')
    this.store.set('tone', tone)
    return { tone }
  }

  // ---------------------------------------------------------------- overview

  week() {
    const since = tracker.addDays(this.today(), -6)
    const attempts = this.store.rows('attempts').filter((a) => a.day >= since)
    const outcomes = this.store.rows('outcomes')
    const failed = new Set(outcomes.filter((o) => o.result === 'failed').map((o) => o.exercise))
    return {
      attempts: attempts.length,
      corrected: new Set(attempts.filter((a) => a.correct && failed.has(a.exercise)).map((a) => a.exercise)).size,
      reviews: outcomes.filter((o) => o.day >= since && o.mode === 'review').length,
      days: new Set(attempts.map((a) => a.day)).size,
    }
  }

  state() {
    const sts = this.statuses()
    const skills = Object.entries(sts).map(([id, s]) => ({
      id, title: this.titles[id], chapter: this.skills.get(id)!.chapter, prerequisites: this.graph[id], state: s.state, due: s.due, successes: s.successes,
    }))
    const used = new Set(skills.map((s) => s.chapter))
    const diagnostic = skills.length > 0 && !this.store.get('diagnostic_done')
    return {
      chapters: this.chapters.filter((c) => used.has(c.id)), skills,
      today: {
        kind: diagnostic ? 'diagnostic' : 'normal', reviews: skills.filter((s) => s.state === 'review-due').length,
        proposals: tracker.proposals(this.graph, this.titles, this.store.rows('outcomes'), this.today()),
      },
      ai: this.aiFlags(), week: this.week(),
      storage: !this.store.backend.lasting ? 'temporary' : this.store.late ? 'late' : 'ok',
    }
  }

  lesson(skill: string) {
    const pack = this.packs.get(skill)
    if (!pack || !this.skills.has(skill)) throw notFound('Pas encore de leçon pour cette compétence.')
    return { skill, title: this.titles[skill], ...pack.lesson }
  }

  // ---------------------------------------------------------------- drawing and storing

  /** Least recently used template first, with numbers not seen in the last 20 draws */
  draw(skill: string, templates: Template[]): Exercise {
    const rows = this.store.rows('exercises').filter((r) => r.skill === skill).slice(-20).reverse()
    const seen = new Set(rows.map((r) => r.template + r.params))
    const age = (t: Template) => {
      const i = rows.findIndex((r) => r.template === t.id)
      return i < 0 ? Infinity : i
    }
    const order = this.rng.shuffle([...templates]).sort((a, b) => (age(a) === age(b) ? 0 : age(b) - age(a)))
    let fallback: Exercise | null = null
    for (const t of order) {
      for (let i = 0; i < 30; i++) {
        let ex: Exercise
        try {
          ex = draw(t, this.rng)
        } catch {
          break
        }
        if (!seen.has(ex.template_id + paramsKey(ex.params))) return ex
        fallback = ex
      }
    }
    if (fallback) return fallback
    throw notFound("Pas d'exercice disponible pour cette compétence.")
  }

  keep(ex: Exercise, mode: string, source?: string, checkable = true) {
    const perm: Record<string, number[]> = {}
    for (const f of ex.fields) {
      if (f.type !== 'choice' && f.type !== 'order') continue
      const order = f.options!.map((_, i) => i)
      for (let i = 0; i < 20; i++) {
        this.rng.shuffle(order)
        if (f.type === 'choice' || order.some((v, k) => v !== (f.answer as number[])[k])) break
      }
      perm[f.id] = order
    }
    const row: ExerciseRow = {
      id: newId(), created: this.now(), skill: ex.skill, mode, template: ex.template_id, params: paramsKey(ex.params),
      source: source ?? (this.store.tables.templates.has(ex.template_id) ? 'ai' : 'pack'),
      data: { ex, perm, checkable }, attempts: 0, hints: 0, solved: false, last_answer: '',
    }
    this.store.put('exercises', row)
    return this.show(row)
  }

  load(id: string): ExerciseRow {
    const row = this.store.tables.exercises.get(id)
    if (!row) throw notFound("Cet exercice n'existe pas.")
    return row
  }
  view = (id: string) => this.show(this.load(id))

  /** The only shape of an exercise that leaves the server: no answers, mistakes, hints or solution. */
  private show(row: ExerciseRow) {
    const { ex, perm, checkable } = row.data
    return {
      id: row.id, skill: ex.skill, skillTitle: this.titles[ex.skill] ?? ex.skill, level: ex.level, mode: row.mode, statement: ex.statement,
      fields: ex.fields.map((f) => ({
        id: f.id, label: f.label, type: f.type, ...(f.unit ? { unit: f.unit } : {}), ...(perm[f.id] && { options: perm[f.id].map((i) => f.options![i]) }),
      })),
      checkable, attempts: row.attempts, hintsUsed: row.hints, solved: row.solved, source: row.source, ...(ex.figure && { figure: ex.figure }),
    }
  }

  // ---------------------------------------------------------------- choosing

  newExercise(skill: string | null, mode: string) {
    if (!MODES.includes(mode)) throw bad('Mode inconnu.')
    if (mode === 'diagnostic') return this.diagnostic()
    const all = Object.keys(this.graph)
    if (skill && !all.includes(skill)) throw notFound("Pas encore d'exercices pour cette compétence.")
    if (!all.length) throw notFound("Aucune leçon n'est encore disponible.")
    this.store.set('diagnostic_done', '1') // starting anything else skips the starting test
    const sts = this.statuses()
    if (mode === 'twin') skill ||= all.find((k) => this.store.get('twin:' + k) !== null) ?? null
    if (!skill) {
      const proposed = tracker.proposals(this.graph, this.titles, this.store.rows('outcomes'), this.today())
      if (mode === 'defi') {
        const known = all.filter((k) => sts[k].state !== 'new')
        const others = known.filter((k) => k !== this.store.get('defi_last'))
        if (known.length) skill = this.rng.choice(others.length ? others : known)
      } else if (mode === 'review') skill = all.find((k) => sts[k].state === 'review-due') ?? null
      skill ??= proposed[0]?.skill ?? this.rng.choice(all)
    }
    const templates = this.packs.templates(skill)
    if (mode === 'defi') {
      this.store.set('defi_last', skill)
      return this.keep(this.draw(skill, minBy(templates, (t) => -t.level)), mode)
    }
    const twin = this.store.get('twin:' + skill)
    if (twin !== null) {
      this.store.set('twin:' + skill, null)
      const same = templates.filter((t) => t.id === twin)
      return this.keep(this.draw(skill, same.length ? same : templates), 'twin')
    }
    const st = sts[skill]
    const want = st.state === 'solid' || st.state === 'review-due' ? 2 : Math.min(3, 1 + st.successes)
    return this.keep(this.draw(skill, minBy(templates, (t) => Math.abs(t.level - want))), mode)
  }

  private diagnosticResults() {
    return new Map(this.store.rows('outcomes').filter((o) => o.mode === 'diagnostic' && o.skill in this.graph).map((o) => [o.skill, o.result === 'unaided']))
  }

  private diagnostic() {
    if (!this.store.get('diagnostic_done')) {
      const pending = this.store.tables.exercises.get(this.store.get('diagnostic_exercise') ?? '')
      if (pending && !pending.attempts) return this.show(pending)
      const rest = Object.keys(this.graph).filter((k) => k.endsWith('.1') || k.includes('-F'))
      const skill = tracker.nextDiagnostic(this.graph, this.diagnosticResults(), [...SEEDS, ...rest])
      if (skill) {
        const ex = this.keep(this.draw(skill, minBy(this.packs.templates(skill), (t) => t.level)), 'diagnostic')
        this.store.set('diagnostic_exercise', ex.id)
        return ex
      }
      this.store.set('diagnostic_done', '1')
    }
    return { done: true, summary: [...this.diagnosticResults()].map(([skill, ok]) => ({ skill, title: this.titles[skill], ok })) }
  }

  // ---------------------------------------------------------------- answering

  answer(id: string, answers: Record<string, unknown>) {
    const row = this.load(id)
    const { ex, perm, checkable } = row.data
    const fields: Record<string, { correct: boolean; reason?: string; say?: string }> = {}
    const reply = (correct: boolean, message: string, counted: boolean, nextHint = false, twin = false) =>
      ({ correct, fields, message, state: this.skillState(ex.skill), nextHint, twin, counted })

    if (!checkable || !ex.fields.length) return reply(false, "Je ne peux pas vérifier cet exercice. Demande-moi de l'aide si tu veux.", false)
    const verdicts: Verdict[] = []
    for (const f of ex.fields) {
      let given = answers[f.id]
      const order = perm[f.id]
      if (order) {
        const back = (i: unknown) => order[typeof i === 'string' && /^\d+$/.test(i) ? Number(i) : (i as number)] ?? null
        given = Array.isArray(given) ? given.map(back) : back(given)
      }
      const v = check(f, given)
      verdicts.push(v)
      fields[f.id] = { correct: v.correct, ...(v.reason && { reason: v.reason }), ...(v.mistake && { say: v.mistake.say }) }
    }
    if (verdicts.some((v) => v.reason === 'illisible')) {
      return reply(false, "Je n'arrive pas à lire ta réponse. Vérifie l'écriture : cet essai ne compte pas.", false)
    }
    const correct = verdicts.every((v) => v.correct)
    if (row.solved) return reply(correct, 'Tu as déjà réussi cet exercice.', false)
    const [day, time] = [this.today(), this.now()]
    row.attempts++
    row.solved = correct
    row.last_answer = ex.fields.map((f) => String(answers[f.id]).slice(0, 200)).join(' ; ')
    this.store.put('exercises', row)
    this.store.add('attempts', { exercise: id, skill: ex.skill, day, time, correct, hints: row.hints, mode: row.mode })
    if (row.attempts === 1) {
      this.store.add('outcomes', { exercise: id, skill: ex.skill, day, time, mode: row.mode, result: !correct ? 'failed' : row.hints ? 'aided' : 'unaided' })
    }
    for (const { mistake } of verdicts) {
      if (mistake) this.store.add('mistakes', { skill: ex.skill, tag: mistake.tag, say: mistake.say, time })
    }
    const helped = row.attempts > 1 || row.hints > 0
    const twin = correct && helped && row.source !== 'photo'
    if (twin) this.store.set('twin:' + ex.skill, ex.template_id)
    let message = 'Pas encore. Regarde ton calcul, ou demande un indice.'
    if (correct) {
      message = twin ? "Bravo, c'est juste. Maintenant, un exercice pareil à faire sans aide."
        : helped ? 'Bravo, tu as corrigé ton erreur.' : 'Bravo, tu as trouvé sans aide !'
    } else if (row.mode === 'diagnostic') { // one try, no hints: never invite to retry
      message = "Ce n'est pas ça, mais ce n'est pas grave : on le travaillera ensemble."
    } else if (verdicts.some((v) => v.reason === 'forme')) message = 'La valeur est juste, mais pas encore sous la forme demandée.'
    else if (verdicts.some((v) => v.correct)) message = 'Une partie est juste. Reprends le reste.'
    return reply(correct, message, true, !correct && row.mode !== 'diagnostic', twin)
  }

  // ---------------------------------------------------------------- help

  private needAttempt(row: ExerciseRow) {
    if (row.data.checkable && !row.attempts) {
      throw new Problem(409, 'attempt_first', "Essaie d'abord, même si tu n'es pas sûr : ensuite je t'aide.")
    }
  }

  private hintAt(ex: Exercise, step: number): { step: number; kind: string; last: boolean; text: string; lines?: string[] } {
    const kind = STEPS[step - 1]
    const base = { step, kind, last: step === 5 }
    return kind === 'solution' ? { ...base, text: 'Voici la solution. Lis-la ligne par ligne.', lines: ex.solution } : { ...base, text: ex.hints[kind] }
  }

  hint(id: string) {
    const row = this.load(id)
    this.needAttempt(row)
    row.hints = Math.min(row.hints + 1, 5)
    this.store.put('exercises', row)
    const { ex } = row.data
    if (row.hints === 5 && row.source !== 'photo') this.store.set('twin:' + ex.skill, ex.template_id)
    return this.hintAt(ex, row.hints)
  }

  hints(id: string) {
    const row = this.load(id)
    return { hints: Array.from({ length: row.hints }, (_, i) => this.hintAt(row.data.ex, i + 1)) }
  }

  /** Answers a question sentence by sentence. Each sentence has passed the guard before it is given out. */
  async *tell(id: string, question: string, spoken = false, signal?: AbortSignal): AsyncGenerator<string, Reply> {
    const row = this.load(id)
    const { ex, perm } = row.data
    const text = question.trim().slice(0, 1000)
    if (!text) throw bad('Écris ta question.')
    const comfort = (): Reply => {
      this.log('flag', text)
      this.log('tutor', 'Réponse : ' + tutor.DISTRESS_REPLY)
      return { reply: tutor.DISTRESS_REPLY, by: 'pack' }
    }
    if (tutor.isDistress(text)) { // local check, before any AI call and before any other rule
      yield tutor.DISTRESS_REPLY
      return comfort()
    }
    this.needAttempt(row)
    const step = Math.max(1, row.hints)
    this.log('child', text)
    let said = ''
    let by: Reply['by'] = 'pack'
    if (this.ai.available('tutor')) {
      const choices = ex.fields.filter((f) => perm[f.id]).map((f) => '\nChoix : ' + perm[f.id].map((i) => f.options![i]).join(' | '))
      // no teasing when he is stuck or puts himself down
      const stuck = row.attempts >= 3 || tutor.isLow(text)
      const sentences = this.sentences(tutor.messages({
        statement: ex.statement + choices.join(''), attempt: row.last_answer, text, step, spoken,
        language: this.settings.tutorLanguage, tone: stuck ? 'gentle' : this.tone(),
      }), signal)
      try {
        for await (const sentence of sentences) {
          if ((said + sentence).includes(tutor.ALERT)) {
            yield tutor.DISTRESS_REPLY
            return comfort()
          }
          if (step < 5 && tutor.leaks(said + sentence, ex.fields, ex.statement)) {
            this.log('guard', "Réponse de l'IA remplacée (elle donnait le résultat) : " + said + sentence)
            by = 'pack'
            break
          }
          said += sentence
          by = 'ai'
          yield sentence.trim()
        }
      } catch (e) {
        if (!(e instanceof AIError)) throw e
      }
    }
    if (by === 'pack' && !signal?.aborted) {
      const hint = this.hintAt(ex, step)
      const help = [hint.text, ...(hint.lines ?? [])].join(' ')
      said = `${said.trim()} ${help}`
      yield help
    }
    const reply = said.trim()
    this.log('tutor', 'Réponse : ' + reply)
    return { reply, by }
  }

  private async *sentences(messages: Parameters<AIClient['chat']>[1], signal?: AbortSignal): AsyncGenerator<string> {
    let waiting = ''
    let size = 0
    for await (const piece of this.ai.chat('tutor', messages, signal)) {
      size += piece.length
      const [done, rest] = tutor.cutSentences(waiting + piece)
      waiting = rest
      yield* done
      if (size > 2000) return
    }
    if (waiting.trim()) yield waiting
  }

  async ask(id: string, text: string): Promise<Reply> {
    const telling = this.tell(id, text)
    for (;;) {
      const { done, value } = await telling.next()
      if (done) return value
    }
  }

  // ---------------------------------------------------------------- games

  private buildGame(row: ExerciseRow, kind: games.Kind) {
    const { ex } = row.data
    const all = this.packs.templates(ex.skill)
    const templates = [...all.filter((t) => t.id === ex.template_id), ...all.filter((t) => t.id !== ex.template_id)]
    if (kind === 'match_pairs') return games.matchPairs(templates, this.rng, ex.params)
    const build = kind === 'find_mistake' ? games.findMistake : games.orderSteps
    // the current exercise may only be shown once it is over; otherwise play with other numbers
    if ((row.solved || row.hints >= 5) && row.source !== 'photo') {
      const built = build(ex, this.rng)
      if (built) return built
    }
    for (const t of templates) {
      for (let i = 0; i < 10; i++) {
        let other: Exercise
        try {
          other = draw(t, this.rng)
        } catch {
          break
        }
        if (t.id === ex.template_id && paramsKey(other.params) === paramsKey(ex.params)) continue
        const built = build(other, this.rng)
        if (built) return built
      }
    }
    return null
  }

  gameList(id: string) {
    const row = this.load(id)
    const found: string[] = games.BUILT.filter((k) => this.buildGame(row, k))
    return { games: this.packs.templates(row.skill).length ? [...found, 'boss'] : found }
  }

  game(id: string, kind: string) {
    const row = this.load(id)
    const none = new Problem(404, 'no_game', "Ce jeu n'est pas possible avec cet exercice.")
    const save = (secret: Record<string, unknown>) => {
      row.data.games = { ...row.data.games, [kind]: secret }
      this.store.put('exercises', row)
    }
    if (kind === 'boss') {
      const old = row.data.games?.boss?.ids as string[] | undefined
      if (old?.every((i) => this.store.tables.exercises.has(i))) return { type: 'boss', exercises: old.map(this.view) }
      const templates = this.packs.templates(row.skill)
      if (!templates.length) throw none
      const levels = [...new Set(templates.map((t) => t.level))].sort()
      const exercises = [0, 1, 2].map((i) => levels[i] ?? levels.at(-1))
        .map((level) => this.keep(this.draw(row.skill, templates.filter((t) => t.level === level)), 'defi'))
      save({ ids: exercises.map((e) => e.id) })
      return { type: 'boss', exercises }
    }
    const built = (games.BUILT as readonly string[]).includes(kind) ? this.buildGame(row, kind as games.Kind) : null
    if (!built) throw none
    save(built.secret)
    return built.shown
  }

  play(id: string, kind: string, result: unknown) {
    const secret = this.load(id).data.games?.[kind]
    if (!secret) throw new Problem(404, 'no_game', "Lance d'abord le jeu.")
    if (kind === 'boss') {
      const correct = (secret.ids as string[]).every((i) => this.store.tables.exercises.get(i)?.solved)
      return { correct, message: correct ? 'Boss vaincu !' : 'Le boss tient encore.', explain: 'Réussis les trois questions.' }
    }
    const judged = games.judge(kind, secret, result)
    if (!judged) throw bad('Réponse de jeu illisible.')
    return {
      correct: judged.ok, message: judged.ok ? 'Bien joué !' : 'Pas encore, essaie à nouveau.',
      explain: judged.ok || kind !== 'find_mistake' ? judged.explain : 'Cherche la ligne qui ne suit pas de la précédente.',
    }
  }

  // ---------------------------------------------------------------- photo, new exercises

  confirmPhoto(body: { statement: string; expression: string; task: string; skill: string }) {
    const statement = body.statement.trim().slice(0, 1000)
    const expression = body.expression.trim().replace(/^\$+|\$+$/g, '').slice(0, 200)
    const { task, skill } = body
    if (!statement || !Object.hasOwn(photo.QUESTIONS, task) || !this.skills.has(skill)) throw bad("Il manque l'énoncé, la consigne ou la compétence.")
    if (tutor.isDistress(statement)) {
      this.log('flag', statement)
      throw new Problem(422, 'talk_to_adult', tutor.DISTRESS_REPLY)
    }
    const ex = photo.buildExercise(skill, statement, expression, task, this.packs.get(skill)?.lesson)
    if (expression && !statement.includes(expression)) ex.statement = `${statement}\n$${expression}$`
    if (!ex.fields.length) this.log('flag', 'Exercice non vérifiable : ' + statement)
    return this.keep(ex, 'photo', 'photo', ex.fields.length > 0)
  }

  async generate(skill: string) {
    if (!this.ai.available('generate')) throw new AIOff('generate')
    const pack = this.packs.get(skill)
    if (!pack || !this.skills.has(skill)) throw notFound('Compétence inconnue.')
    const model = pack.templates.find((t) => !t.figure)
    const example = model && Object.fromEntries(Object.entries(model).filter(([k, v]) =>
      k !== 'skill' && v !== null && (typeof v !== 'object' || Object.keys(v).length)))
    const [accepted, reasons] = await generate(this.ai, skill, this.titles[skill], this.rng.choice([1, 2, 3]), example)
    for (const item of accepted) {
      this.store.put('templates', { id: item.id, skill, data: item })
      pack.templates.push(parseTemplate(item, skill))
    }
    return { accepted: accepted.length, rejected: reasons.length, reasons }
  }

  // ---------------------------------------------------------------- parent

  parent() {
    const sts = this.statuses()
    const named = (skill: string) => ({ skill, title: this.titles[skill] })
    const weak = Object.entries(sts).flatMap(([skill, s]) => {
      const mistakes = new Map<string, { tag: string; say: string; count: number }>()
      for (const m of this.store.rows('mistakes')) {
        if (m.skill !== skill) continue
        const same = mistakes.get(m.tag)
        mistakes.set(m.tag, { tag: m.tag, say: m.say, count: (same?.count ?? 0) + 1 })
      }
      if (!tracker.unproven(s) || !(mistakes.size || s.failures)) return []
      const cause = s.failures >= 2 ? tracker.weakCause(this.graph, sts, skill) : null
      return [{ ...named(skill), mistakes: [...mistakes.values()].sort((a, b) => b.count - a.count).slice(0, 5), ...(cause && { cause: named(cause) }) }]
    })
    const log = this.store.rows('log').reverse().map(({ time, kind, text }) => ({ time, kind, text }))
    return {
      learned: Object.keys(sts).filter((k) => !tracker.unproven(sts[k])).map(named), weak, week: this.week(),
      log: log.slice(0, 200), flagged: log.filter((l) => l.kind === 'flag').slice(0, 200),
      cost: { month: Math.round(this.ai.monthCost() * 1e4) / 1e4, cap: this.settings.capUsd }, tone: this.tone(),
    }
  }
}
