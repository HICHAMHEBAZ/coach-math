// Exercise from a confirmed photo (or typed): the engine builds the answer, the hints stay general.
import * as dsl from './maths/dsl.ts'
import { check, parseLatex, stored, type Field } from './maths/check.ts'
import { add, div, MINUS, mul, neg, num, pow, sign, sqrt, sub, symbols, type E } from './maths/expr.ts'
import { asConstant, fromPoly, isZero, toFrac, type Poly } from './maths/poly.ts'
import { canonicalInput, type DrawnField, type Exercise, type Lesson } from './packs.ts'

export const QUESTIONS: Record<string, string> = {
  expand: 'Que doit-on faire quand on développe ? Quels produits vois-tu ?',
  factor: 'Vois-tu un facteur commun, ou une identité remarquable ?',
  simplify: "Qu'est-ce qui peut se réduire ou se simplifier ici ?",
  solve: "Quelle est l'inconnue, et comment la laisser seule d'un côté ?",
  compute: 'Quelle opération fais-tu en premier, et pourquoi ?',
  other: "Que demande exactement l'énoncé, et que connais-tu déjà ?",
}

const simplify = (e: E) => dsl.call('simplify', e) as E

/** Real solutions of a first or second degree equation in one letter, smallest first; null when it is something else */
export function solve(diff: E): E[] | null {
  const [top, bottom] = toFrac(diff)
  const letters = symbols(diff)
  if (letters.length !== 1 || !asConstant(bottom)) return null
  const parts: Poly[] = [new Map(), new Map(), new Map()]
  for (const { m, c } of top.values()) {
    const own = m.find((f) => f.g.base.k === 's' && f.g.base.name === letters[0])
    const rest = m.filter((f) => f !== own)
    const degree = own ? own.e : num(0)
    if (rest.some((f) => symbols(f.g.base).length) || degree.q !== 1n || degree.p < 0n || degree.p > 2n) return null
    const key = rest.map((f) => `${f.g.key}^${f.e.key}`).join('*')
    parts[Number(degree.p)].set(key, { m: rest, c })
  }
  const [c, b, a] = parts.map(fromPoly)
  if (isZero(a)) return isZero(b) ? null : [simplify(div(neg(c), b))]
  const delta = sub(pow(b, num(2)), mul(num(4), a, c))
  const at = (root: E) => simplify(div(add(neg(b), root), mul(num(2), a)))
  if (isZero(delta)) return [at(num(0))]
  if (sign(delta) === -1) return []
  const root = sqrt(simplify(delta))
  const both = [at(mul(MINUS, root)), at(root)]
  return sign(a) === -1 ? both.reverse() : both
}

function form(task: string, v: E): string {
  if (task === 'expand') return 'expanded'
  if (task === 'factor') return 'factored'
  if (symbols(v).length) return 'expanded'
  return v.k === 'n' ? 'irreducible' : 'simplified_root'
}

/** Field for a task, or null when the engine cannot check it */
export function buildField(task: string, expression: string): DrawnField | null {
  if (task === 'other' || !expression) return null
  try {
    let field: Field
    if (task === 'solve') {
      const sides = expression.split('=')
      if (sides.length !== 2) return null
      const roots = solve(sub(parseLatex(sides[0].trim()), parseLatex(sides[1].trim())))
      if (!roots?.length) return null
      field = { type: 'set', answer: roots.map(dsl.toDsl) }
    } else {
      const read = parseLatex(expression)
      const v = task === 'expand' || task === 'factor' ? (dsl.call(task, read) as E) : simplify(read)
      field = { type: symbols(v).length ? 'expression' : 'number', answer: dsl.toDsl(v), form: form(task, v) }
      // a decimal calculation is answered in decimals, not as a fraction
      if (field.form === 'irreducible' && /[,.]/.test(expression)) delete field.form
    }
    const whole = { ...field, id: 'r', label: 'Réponse', mistakes: [] } as unknown as DrawnField
    return check(whole, canonicalInput(whole)).correct ? whole : null
  } catch {
    return null
  }
}

export function buildExercise(skill: string, statement: string, expression: string, task: string, lesson?: Lesson): Exercise {
  const field = buildField(task, expression)
  const example = lesson?.example
  const worked = example ? [example.statement, ...example.steps].join(' ') : ''
  const answers = field ? (Array.isArray(field.answer) ? field.answer : [field.answer]) : []
  return {
    template_id: '', skill, level: 2, params: {}, statement, figure: null, fields: field ? [field] : [],
    hints: {
      question: QUESTIONS[task],
      idea: `Règle utile : ${lesson?.remember[0] ?? "Relis l'énoncé et note ce que tu connais."}`,
      method: worked ? `Regarde cet exemple du même type. ${worked}` : 'Avance une transformation à la fois et vérifie chaque ligne.',
      first_line: expression ? `Commence par recopier $${expression}$, puis écris dessous ta première transformation.`
        : "Commence par écrire les données de l'énoncé.",
    },
    solution: [
      field ? `Résultat vérifié par le calculateur : ${answers.map((a) => `$${dsl.latex(stored(a))}$`).join(' ; ')}`
        : 'Je ne peux pas vérifier cet exercice : montre ta réponse à ton professeur ou à un parent.',
      ...(example ? ['Exemple du même type : ' + example.statement, ...example.steps] : []),
    ],
  }
}
