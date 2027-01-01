export type FieldType = 'expression' | 'number' | 'choice' | 'order' | 'set'
export type Field = { id: string; label: string; type: FieldType; unit?: string; options?: string[] }
export type Mode = 'practice' | 'review' | 'defi' | 'diagnostic' | 'twin' | 'photo'
export type SkillStateName = 'new' | 'learning' | 'solid' | 'review-due'
export type Point = [number, number]
export type Figure = {
  points: Record<string, Point>
  segments?: { from: string; to: string; label?: string; style?: 'solid' | 'dashed' }[]
  right_angles?: [string, string, string][]
  angles?: { at: [string, string, string]; label?: string }[]
  circles?: { center: string; through: string }[]
  hidden_labels?: string[]
  alt: string
}
export type Exercise = {
  id: string
  skill: string
  skillTitle: string
  level: 1 | 2 | 3
  mode: Mode
  statement: string
  figure?: Figure
  fields: Field[]
  checkable: boolean
  attempts: number
  hintsUsed: number
  solved: boolean
  source: 'pack' | 'photo' | 'ai'
}
export type Chapter = { id: string; title: string }
export type Skill = {
  id: string
  title: string
  chapter: string
  prerequisites: string[]
  state: SkillStateName
  due: string | null
  successes: number
}
export type Proposal = { skill: string; title: string; mode: Mode; reason: string }
export type Week = { attempts: number; corrected: number; reviews: number; days: number }
export type AiJobs = { tutor: boolean; vision: boolean; speech: boolean; generate: boolean; tts: boolean }
export type DarijaPhrase = { id: string; say: string; latin: string; fr: string }
export type DarijaResult = { model: string; heard: string; wrong: number; ok: boolean; missing: string[] }
export type AppState = {
  chapters: Chapter[]
  skills: Skill[]
  today: { kind: 'diagnostic' | 'normal'; reviews: number; proposals: Proposal[] }
  ai: AiJobs
  week: Week
  /** late: the last save failed and will be tried again. temporary: nothing is kept after a restart. */
  storage: 'ok' | 'late' | 'temporary'
}
export type Lesson = {
  skill: string
  title: string
  idea: string[]
  example: { statement: string; steps: string[] }
  remember: string[]
}
export type DiagnosticDone = { done: true; summary: { skill: string; title: string; ok: boolean }[] }
export type Answer = string | number | number[]
export type Verdict = {
  correct: boolean
  fields: Record<string, { correct: boolean; reason?: string | null; say?: string | null }>
  message: string
  state: SkillStateName
  nextHint: boolean
  twin: boolean
  counted: boolean
}
export type HintKind = 'question' | 'idea' | 'method' | 'first_line' | 'solution'
export type Hint = { step: number; kind: HintKind; text: string; lines?: string[]; last: boolean }
export type TalkEvent =
  | { type: 'heard' | 'say'; text: string }
  | { type: 'sound'; wav: string }
  | { type: 'done'; reply: string; by: 'ai' | 'pack' }
  | { type: 'error'; code: string; message: string }
export type Tone = 'sarcastic' | 'gentle'
export type AskReply = { reply: string; by: 'ai' | 'pack' }
export type GameType = 'find_mistake' | 'order_steps' | 'match_pairs' | 'boss'
export type Game =
  | { type: 'find_mistake'; lines: string[]; prompt: string }
  | { type: 'order_steps'; lines: string[]; prompt: string }
  | { type: 'match_pairs'; left: string[]; right: string[]; prompt: string }
  | { type: 'boss'; exercises: Exercise[] }
export type GameResult = { line: number } | { order: number[] } | { pairs: [number, number][] }
export type GameVerdict = { correct: boolean; message: string; explain: string }
export type PhotoTask = 'expand' | 'factor' | 'simplify' | 'solve' | 'compute' | 'other'
export type PhotoReading = {
  token: string
  statement: string
  expression?: string
  task?: string
  skill?: string
  doubts: string[]
}
export type PhotoConfirm = { token?: string; statement: string; expression?: string; task: PhotoTask; skill: string }
export type ParentReport = {
  learned: ({ skill: string; title: string } | string)[]
  weak: {
    skill: string
    title: string
    mistakes: { tag: string; say: string; count: number }[]
    cause?: { skill: string; title: string } | null
  }[]
  week: Week
  log: { time: string; kind: string; text: string }[]
  flagged: unknown[]
  cost: { month: number; cap: number }
  tone: Tone
}
