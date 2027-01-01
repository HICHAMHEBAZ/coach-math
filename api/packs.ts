// Lesson packs: load YAML, draw exercises, validate templates (written by hand or by the AI).
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { parse } from 'yaml'
import * as dsl from './maths/dsl.ts'
import { check, FORMS, matchSet, sameValue, stored as readStored, type Field, type Mistake } from './maths/check.ts'
import { absolute, introot, isInt, num, rcmp, rmul, rdiv, toNumber, ONE, type E, type Num } from './maths/expr.ts'
import { latex } from './maths/latex.ts'
import { Rng } from './rng.ts'

const TYPES = ['expression', 'number', 'choice', 'order', 'set']
export const HINTS = ['question', 'idea', 'method', 'first_line'] as const
const MAX_DRAWS = 200
const DRAW_MS = 3000
const VALIDATE_MS = 20_000
const TEMPLATE_KEYS = ['id', 'level', 'params', 'constraints', 'derived', 'statement', 'figure', 'fields', 'hints', 'solution']
const FIELD_KEYS = ['id', 'label', 'type', 'answer', 'form', 'unit', 'options', 'mistakes', 'tolerance']
const FIGURE_KEYS = ['points', 'segments', 'right_angles', 'angles', 'circles', 'hidden_labels', 'alt']

export class PackError extends Error {}

type Obj = Record<string, unknown>
export type DrawnField = Field & { id: string; label: string; type: string; answer: unknown; mistakes: Mistake[] }
export type Hints = Record<(typeof HINTS)[number], string>
export type Params = Record<string, number | string>
export type Lesson = { idea: string[]; example: { statement: string; steps: string[] }; remember: string[] }
export type Template = {
  id: string
  skill: string
  level: number
  statement: string
  fields: DrawnField[]
  hints: Hints
  solution: string[]
  params: Record<string, { range?: [number, number]; choices?: (number | string)[] }>
  constraints: string[]
  derived: Record<string, string | number>
  figure: Obj | null
}
export type Pack = { skill: string; lesson: Lesson; templates: Template[] }
export type Exercise = {
  template_id: string
  skill: string
  level: number
  params: Params
  statement: string
  figure: Obj | null
  fields: DrawnField[]
  hints: Hints
  solution: string[]
}

export class Packs {
  packs = new Map<string, Pack>()
  problems: [string, string, string][] = [] // file name, template id, message
  get = (skill: string) => this.packs.get(skill)
  templates = (skill: string) => this.packs.get(skill)?.templates ?? []
  template = (id: string) => [...this.packs.values()].flatMap((p) => p.templates).find((t) => t.id === id)
}

// ---------------------------------------------------------------- reading

function need(condition: unknown, message: string): asserts condition {
  if (!condition) throw new PackError(message)
}
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isInteger = (v: unknown, size = 1e9): v is number => Number.isInteger(v) && Math.abs(v as number) <= size

function text(v: unknown, what: string, limit = 2000): string {
  need(typeof v === 'string' && v.length <= limit, `${what} : texte attendu (max ${limit} caractères)`)
  return v
}
function listing(v: unknown, what: string, limit: number): unknown[] {
  need(Array.isArray(v) && v.length <= limit, `${what} : liste attendue (max ${limit})`)
  return v
}
function mapping(v: unknown, what: string, limit = 50): Obj {
  need(isObj(v) && Object.keys(v).length <= limit, `${what} : dictionnaire attendu`)
  return v
}
function noUnknown(v: Obj, known: string[], message: string) {
  const unknown = Object.keys(v).filter((k) => !known.includes(k)).sort()
  need(!unknown.length, `${message} ${unknown.join(', ')}`)
}
const goodName = (name: string) => /^\p{L}[\p{L}\p{N}_]{0,29}$/u.test(name) && !dsl.FUNCTIONS.has(name) && !(name in {})

function param(name: string, spec: unknown) {
  need(goodName(name), `nom de paramètre interdit : ${name.slice(0, 30)}`)
  need(isObj(spec) && Object.keys(spec).length === 1, `param ${name} : range ou choices`)
  if ('range' in spec) {
    const r = spec.range
    need(Array.isArray(r) && r.length === 2 && r.every((n) => isInteger(n)) && r[0] <= r[1],
      `param ${name} : range [min, max] d'entiers (max 10^9)`)
  } else {
    const values = listing(spec.choices, `param ${name}.choices`, 100)
    need(values.length && values.every((v) => isInteger(v) || (typeof v === 'string' && v.length <= 200)),
      `param ${name} : choices = entiers ou textes`)
  }
  return spec as Template['params'][string]
}

function field(data: unknown): DrawnField {
  const f = { ...mapping(data, 'field') }
  noUnknown(f, FIELD_KEYS, 'clé de field inconnue :')
  const id = text(f.id, 'field.id', 30)
  const type = String(f.type)
  need(TYPES.includes(type), `field ${id} : type inconnu ${type.slice(0, 30)}`)
  need(f.form == null || Object.hasOwn(FORMS, String(f.form)), `field ${id} : forme inconnue ${String(f.form).slice(0, 30)}`)
  f.label = text(f.label ?? '', 'label', 300)
  if ('unit' in f) text(f.unit, 'unit', 30)
  if ('tolerance' in f) need(typeof f.tolerance === 'number' && f.tolerance > 0 && f.tolerance < 1e9, 'tolerance : nombre positif')
  if (type === 'choice' || type === 'order') {
    const options = listing(f.options, `field ${id}.options`, 8)
    need(options.length >= 2, `field ${id} : au moins 2 options`)
    options.forEach((o) => text(o, 'option', 500))
  } else need(!('options' in f), `field ${id} : options inutiles pour ${type}`)
  if (type === 'order') need(!('answer' in f) && !('mistakes' in f), `field ${id} : order n'a ni answer ni mistakes`)
  else need('answer' in f, `field ${id} : answer manquante`)
  if (type === 'set') need(listing(f.answer, `field ${id}.answer`, 10).length, 'set : liste de réponses')
  for (const m of listing(f.mistakes ?? [], 'mistakes', 10)) {
    need(isObj(m) && Object.keys(m).sort().join() === 'say,tag,when', 'mistake : clés when, tag, say')
    text(m.tag, 'tag', 60)
    text(m.say, 'say', 600)
  }
  return f as DrawnField
}

export function parseTemplate(raw: unknown, skill: string): Template {
  const data = mapping(raw, 'template')
  noUnknown(data, TEMPLATE_KEYS, 'clé de template inconnue :')
  const id = text(data.id, 'id', 60)
  need(data.level === 1 || data.level === 2 || data.level === 3, 'level : 1, 2 ou 3')
  const params = Object.fromEntries(Object.entries(mapping(data.params ?? {}, 'params', 20)).map(([n, s]) => [n, param(n, s)]))
  const derived = mapping(data.derived ?? {}, 'derived', 30)
  for (const [name, src] of Object.entries(derived)) {
    need(goodName(name) && !Object.hasOwn(params, name), `nom derived interdit : ${name.slice(0, 30)}`)
    need(typeof src === 'string' || Number.isInteger(src), `derived ${name} : expression attendue`)
  }
  const constraints = listing(data.constraints ?? [], 'constraints', 15).map((c) => text(c, 'contrainte', 300))
  const fields = listing(data.fields, 'fields', 8).map(field)
  need(fields.length, 'au moins un field')
  need(new Set(fields.map((f) => f.id)).size === fields.length, 'id de field en double')
  const hints = mapping(data.hints, 'hints')
  need(Object.keys(hints).length === 4 && HINTS.every((h) => h in hints), `hints : exactement ${HINTS.join(', ')}`)
  Object.values(hints).forEach((h) => text(h, 'hint', 600))
  const solution = listing(data.solution, 'solution', 20).map((s) => text(s, 'ligne de solution', 600))
  need(solution.length >= 2, 'solution : au moins 2 lignes')
  const figure = data.figure == null ? null : mapping(data.figure, 'figure')
  return {
    id, skill, level: data.level, statement: text(data.statement, 'statement'), fields, hints: { ...hints } as Hints, solution, params,
    constraints, derived: { ...derived } as Template['derived'], figure,
  }
}

function lesson(raw: unknown): Lesson {
  const data = mapping(raw, 'lesson')
  const texts = (v: unknown, what: string, limit: number) => listing(v, what, limit).map((p) => text(p, what))
  const example = mapping(data.example, 'lesson.example')
  return {
    idea: texts(data.idea, 'lesson.idea', 6),
    example: { statement: text(example.statement, 'lesson.example.statement'), steps: texts(example.steps, 'lesson.example.steps', 12) },
    remember: texts(data.remember, 'lesson.remember', 6),
  }
}

export const describe = (e: unknown) =>
  e instanceof PackError || e instanceof dsl.DSLError ? e.message : `${(e as Error).name}: ${String((e as Error).message).replace(/\s+/g, ' ').slice(0, 200)}`

/** Bad templates are reported and skipped, so that one mistake does not hide a whole lesson. */
export function loadFile(path: string, result: Packs) {
  const name = basename(path)
  let skill: string
  let pack: Pack
  let raw: unknown[]
  try {
    const source = readFileSync(path, 'utf8')
    need(source.length <= 500_000, 'fichier trop gros')
    const data = parse(source)
    need(isObj(data), 'le fichier doit contenir skill, lesson, templates')
    skill = text(data.skill, 'skill', 30)
    pack = result.packs.get(skill) ?? { skill, lesson: lesson(data.lesson), templates: [] }
    raw = listing(data.templates, 'templates', 200)
  } catch (e) {
    result.problems.push([name, '-', describe(e)])
    return
  }
  result.packs.set(skill, pack)
  raw.forEach((item, i) => {
    try {
      const template = parseTemplate(item, skill)
      need(!result.template(template.id), 'id de template en double')
      pack.templates.push(template)
    } catch (e) {
      result.problems.push([name, String((isObj(item) && item.id) || `#${i + 1}`).slice(0, 60), describe(e)])
    }
  })
}

export const packFiles = (directory: string) =>
  existsSync(directory) ? readdirSync(directory).filter((f) => f.endsWith('.yaml')).sort().map((f) => join(directory, f)) : []

export function loadPacks(directory: string): Packs {
  const result = new Packs()
  for (const path of packFiles(directory)) loadFile(path, result)
  return result
}

// ---------------------------------------------------------------- drawing

const inTime = (deadline: number, what = 'tirage trop long') => need(performance.now() < deadline, what)

function drawParams(t: Template, rng: Rng, deadline: number, fixed?: Params): [Params, dsl.Names] {
  let error = ''
  for (let i = 0; i < (fixed ? 1 : MAX_DRAWS); i++) {
    const drawn: Params = fixed ?? Object.fromEntries(Object.entries(t.params).map(([name, spec]) =>
      [name, spec.range ? rng.int(...spec.range) : rng.choice(spec.choices!)]))
    const names: dsl.Names = { ...drawn }
    error = ''
    try {
      for (const [name, src] of Object.entries(t.derived)) {
        names[name] = dsl.evaluate(src, names)
        inTime(deadline)
      }
      if (t.constraints.every((c) => dsl.evaluate(c, names) === true)) return [drawn, names]
    } catch (e) {
      if (!(e instanceof dsl.DSLError)) throw e
      error = e.message
    }
    inTime(deadline)
  }
  throw new PackError(`aucun tirage ne respecte les contraintes${error && ` (${error})`}`)
}

function value(src: unknown, names: dsl.Names): E {
  const v = dsl.evaluate(src, names)
  need(dsl.isExpr(v), `réponse non numérique : ${String(src).slice(0, 60)}`)
  return v
}

function drawField(f: DrawnField, names: dsl.Names): DrawnField {
  const options = f.options?.map((o) => dsl.render(o, names))
  const stored = (src: unknown): unknown => {
    if (f.type === 'choice') {
      const v = value(src, names)
      need(isInt(v) && v.p >= 0n && v.p < BigInt(options!.length), `field ${f.id} : indice d'option invalide`)
      return Number(v.p)
    }
    return Array.isArray(src) ? listing(src, 'liste', 10).map((s) => dsl.toDsl(value(s, names))) : dsl.toDsl(value(src, names))
  }
  return {
    id: f.id, label: dsl.render(f.label, names), type: f.type,
    ...(f.form != null && { form: f.form }), ...(f.unit != null && { unit: f.unit }), ...(f.tolerance != null && { tolerance: f.tolerance }),
    ...(options && { options }),
    answer: f.type === 'order' ? options!.map((_, i) => i) : stored(f.answer),
    mistakes: (f.mistakes ?? []).map((m) => ({ when: stored(m.when), tag: m.tag, say: dsl.render(m.say, names) })),
  }
}

function coordinate(src: unknown, names: dsl.Names): number {
  const v = typeof src === 'number' ? src : toNumber(value(src, names))
  need(Number.isFinite(v) && Math.abs(v) < 1e6, 'figure : coordonnée invalide')
  return Number(v.toFixed(4)) + 0
}

function drawFigure(figure: Obj, names: dsl.Names): Obj {
  noUnknown(figure, FIGURE_KEYS, 'figure : clé inconnue')
  const points: Record<string, number[]> = {}
  for (const [name, xy] of Object.entries(mapping(figure.points, 'figure.points', 30))) {
    need(Array.isArray(xy) && xy.length === 2, `figure : point ${name.slice(0, 10)} = [x, y]`)
    points[name] = xy.map((c) => coordinate(c, names))
  }
  const ref = (p: unknown): string => {
    need(typeof p === 'string' && Object.hasOwn(points, p), `figure : point inconnu ${String(p).slice(0, 10)}`)
    return p
  }
  const triple = (t: unknown) => {
    need(Array.isArray(t) && t.length === 3, 'figure : trois points attendus')
    return t.map(ref)
  }
  const label = (v: Obj) => ('label' in v ? { label: dsl.render(text(v.label, 'label', 200), names) } : {})
  const shape = (v: unknown, keys: string[], what: string): Obj => {
    need(isObj(v) && Object.keys(v).every((k) => keys.includes(k)), `figure : ${what}`)
    return v
  }
  const out: Obj = { points, alt: dsl.render(text(figure.alt, 'figure.alt', 600), names) }
  need(out.alt, 'figure : alt obligatoire')
  const each = (key: string, make: (v: unknown) => unknown) => {
    if (key in figure) out[key] = listing(figure[key], `figure.${key}`, 40).map(make)
  }
  each('segments', (v) => {
    const s = shape(v, ['from', 'to', 'label', 'style'], 'segment = from, to, label, style')
    need(!('style' in s) || s.style === 'solid' || s.style === 'dashed', 'figure : style solid ou dashed')
    return { from: ref(s.from), to: ref(s.to), ...label(s), ...('style' in s && { style: s.style }) }
  })
  each('right_angles', triple)
  each('angles', (v) => {
    const a = shape(v, ['at', 'label'], 'angle = at, label')
    return { at: triple(a.at), ...label(a) }
  })
  each('circles', (v) => {
    const c = shape(v, ['center', 'through'], 'cercle = center, through')
    return { center: ref(c.center), through: ref(c.through) }
  })
  each('hidden_labels', ref)
  return out
}

/** `fixed` gives the numbers instead of drawing them (used to compare with known results) */
export function draw(t: Template, rng: Rng, fixed?: Params): Exercise {
  const deadline = performance.now() + DRAW_MS
  const [params, names] = drawParams(t, rng, deadline, fixed)
  const write = (s: string) => {
    inTime(deadline)
    return dsl.render(s, names)
  }
  return {
    template_id: t.id, skill: t.skill, level: t.level, params, statement: write(t.statement),
    figure: t.figure ? drawFigure(t.figure, names) : null, fields: t.fields.map((f) => drawField(f, names)),
    hints: Object.fromEntries(HINTS.map((h) => [h, write(t.hints[h])])) as Hints, solution: t.solution.map(write),
  }
}

// ---------------------------------------------------------------- validation

/** n = base^exp with exp > 1, as small or as large as possible; null when n is not a power */
function perfectPower(n: bigint, largest: boolean): [bigint, number] | null {
  let found: [bigint, number] | null = null
  for (let k = 2; 2n ** BigInt(k) <= n; k++) {
    const base = introot(n, BigInt(k))
    if (base ** BigInt(k) !== n) continue
    found = [base, k]
    if (!largest) break
  }
  return found
}

/** How a pupil would type this value in the required form (null when there is no such writing) */
function answerLatex(v: E, form?: string | null): string | null {
  const minus = v.k === 'n' && v.p < 0n ? '-' : ''
  if (form === 'scientific' && v.k === 'n' && v.p) {
    let a = absolute(v) as Num
    let n = 0
    for (; rcmp(a, num(10)) >= 0; n++) a = rdiv(a, num(10))
    for (; rcmp(a, ONE) < 0; n--) a = rmul(a, num(10))
    try {
      return `${minus}${dsl.call('dec', a)}\\times10^{${n}}`
    } catch {
      return null
    }
  }
  if (form === 'power' && v.k === 'n') {
    const { p, q } = absolute(v) as Num
    const below = p === 1n && q > 1n
    const whole = below ? q : q === 1n ? p : 0n
    if (whole > 1n) {
      const [base, size] = perfectPower(whole, false) ?? [whole, 1]
      const exp = below ? -size : size
      if (!minus) return `${base}^{${exp}}`
      return exp % 2 ? `(-${base})^{${exp}}` : `-${base}^{${exp}}`
    }
    const [top, bottom] = [perfectPower(p, true), perfectPower(q, true)]
    return top && bottom && top[1] === bottom[1] ? `\\left(\\frac{${top[0]}}{${bottom[0]}}\\right)^{${top[1]}}` : null
  }
  if (form === 'factored') v = dsl.call('factor', v) as E
  else if (form === 'rational_denominator' || form === 'simplified_root') v = dsl.call('simplify', v) as E
  return latex(v)
}

/** An input that check() must accept for a drawn field */
export function canonicalInput(f: Field): unknown {
  if (f.type === 'choice' || f.type === 'order') return f.answer
  const write = (a: unknown) => answerLatex(readStored(a), f.form) ?? '?'
  return f.type === 'set' ? (f.answer as unknown[]).map(write).join(';') : write(f.answer)
}

const squash = (s: string) => s.replace(/\s|\\left|\\right|[{}$]|\\[,;]|\\dfrac/g, (m) => (m === '\\dfrac' ? '\\frac' : ''))
const pieces = (s: string) => [...s.matchAll(/\$([^$]*)\$/g)]
  .flatMap((m) => m[1].split(/=|\\approx|\\iff|\\Rightarrow|;/)).map((p) => p.trim()).filter(Boolean)

/** True when a hint states the final answer of a field */
function gives(f: DrawnField, hint: string, given: string[]): boolean {
  if (f.type === 'order') return false
  if (f.type === 'choice') {
    const option = squash(f.options![f.answer as number])
    return option.length >= 12 && squash(hint).includes(option)
  }
  return (f.type === 'set' ? (f.answer as unknown[]) : [f.answer]).some((answer) => {
    const v = readStored(answer)
    const written = answerLatex(v, f.form)
    const canon = written === null ? null : squash(written)
    if (canon && canon.length >= 5 && squash(hint).includes(canon)) return true
    return pieces(hint).some((piece) => !given.includes(piece) && check({ type: 'number', answer: v, form: f.form }, piece).correct
      // without a required form, an equivalent unfinished computation is not the answer
      && (f.form || squash(piece) === canon || /^-?\d+([.,]\d+)?$/.test(squash(piece))))
  })
}

export function badBraces(s: string): boolean {
  const parts = s.replace(/\\\\|\\[{}$]/g, '').split('$')
  if (parts.length % 2 === 0) return true
  return parts.some((segment, i) => {
    if (i % 2 === 0) return false
    let depth = 0
    for (const c of segment) {
      depth += Number(c === '{') - Number(c === '}')
      if (depth < 0) return true
    }
    return depth !== 0 || segment.match(/\\left(?![a-z])/g)?.length !== segment.match(/\\right(?![a-z])/g)?.length
  })
}

export function strings(v: unknown): string[] {
  if (typeof v === 'string') return [v]
  return typeof v === 'object' && v !== null ? Object.values(v).flatMap(strings) : []
}

function checkExercise(ex: Exercise): string[] {
  const problems: string[] = []
  for (const s of strings([ex.statement, ex.figure, ex.fields, ex.hints, ex.solution])) {
    if (s.includes('<<')) problems.push(`<< non résolu : ${s.slice(0, 60)}`)
    else if (badBraces(s)) problems.push(`accolades ou $ mal équilibrés (KaTeX) : ${s.slice(0, 60)}`)
  }
  const given = pieces(ex.statement)
  for (const f of ex.fields) {
    const entry = canonicalInput(f)
    const v = check(f, entry)
    if (!v.correct) {
      problems.push(`field ${f.id} : la réponse ne passe pas sa propre vérification (${v.reason ?? 'valeur'}, forme ${f.form ?? 'libre'}) : ${String(entry).slice(0, 80)}`)
    }
    for (const m of f.mistakes) {
      const equal = f.type === 'choice' ? m.when === f.answer
        : f.type === 'set' ? Array.isArray(m.when) && matchSet(m.when.map(readStored), (f.answer as unknown[]).map(readStored))
          : sameValue(f, readStored(m.when), readStored(f.answer))
      if (equal) problems.push(`field ${f.id} : l'erreur '${m.tag}' est égale à la réponse (params ${JSON.stringify(ex.params)})`)
    }
    for (const [name, hint] of Object.entries(ex.hints)) {
      if (gives(f, hint, given)) problems.push(`indice ${name} : contient la réponse finale du field ${f.id}`)
    }
  }
  return problems
}

const isTemplate = (t: unknown): t is Template => isObj(t) && 'skill' in t && 'derived' in t

/** `t` is a Template or a raw object (AI output). Returns the problems; never throws. */
export function validateTemplate(raw: unknown, draws = 20, skills?: Iterable<string>): string[] {
  try {
    let t = raw as Template
    if (!isTemplate(raw)) {
      need(isObj(raw) && typeof raw.id === 'string', 'template : dictionnaire avec un id attendu')
      t = parseTemplate(raw, raw.id.replace(/-t\w+$/, ''))
    }
    if (skills && ![...skills].includes(t.skill)) return [`skill inconnu : ${t.skill.slice(0, 40)}`]
    const problems = new Set<string>()
    if (!t.id.startsWith(t.skill + '-')) problems.add(`l'id doit commencer par ${t.skill}-`)
    const rng = new Rng(t.id)
    const deadline = performance.now() + VALIDATE_MS
    const seen = new Set<string>()
    for (let i = 0; i < draws && problems.size < 8; i++) {
      const ex = draw(t, rng)
      const key = JSON.stringify(ex.params)
      if (seen.has(key)) continue
      seen.add(key)
      checkExercise(ex).forEach((p) => problems.add(p))
      inTime(deadline, 'validation trop longue')
    }
    return [...problems]
  } catch (e) {
    return [describe(e)]
  }
}
