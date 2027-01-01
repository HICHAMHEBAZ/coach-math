// Games built by code from a pack's solutions and mistakes. No AI.
// Each builder returns what he sees and what stays secret, or null when the game cannot be made.
import * as dsl from './maths/dsl.ts'
import { equal, parseLatex, stored } from './maths/check.ts'
import type { E } from './maths/expr.ts'
import { draw, type Exercise, type Template } from './packs.ts'
import type { Rng } from './rng.ts'

export const BUILT = ['find_mistake', 'order_steps', 'match_pairs'] as const
export type Kind = (typeof BUILT)[number]
type Obj = Record<string, unknown>
type Game = { shown: Obj; secret: Obj }

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function findMistake(ex: Exercise, rng: Rng): Game | null {
  const options: { line: number; text: string; say: string }[] = []
  for (const f of ex.fields) {
    if (f.type !== 'expression' && f.type !== 'number') continue
    const good = dsl.latex(stored(f.answer))
    // only where the answer is the result of an equality, never inside another number
    const spot = new RegExp(`(=\\s*)${escape(good)}(?=\\s*(?:\\$|=|\\\\text|cm|$))`, 'g')
    const line = ex.solution.findLastIndex((s) => s.search(spot) >= 0)
    if (line < 0) continue
    for (const m of f.mistakes) {
      const bad = dsl.latex(stored(m.when))
      if (bad !== good) options.push({ line, text: ex.solution[line].replace(spot, (_, equals: string) => equals + bad), say: m.say })
    }
  }
  if (!options.length) return null
  const { line, text, say } = rng.choice(options)
  return {
    shown: { type: 'find_mistake', lines: ex.solution.with(line, text), prompt: 'Une ligne est fausse. Touche-la.' },
    secret: { line, explain: say, right: ex.solution[line] },
  }
}

export function orderSteps(ex: Exercise, rng: Rng): Game | null {
  if (ex.solution.length < 3) return null
  const lines = [...ex.solution]
  for (let i = 0; i < 20 && lines.every((l, k) => l === ex.solution[k]); i++) rng.shuffle(lines)
  return {
    shown: { type: 'order_steps', lines, prompt: ex.statement + " Remets les étapes dans l'ordre." },
    secret: { lines, correct: ex.solution },
  }
}

/** Statement and answer, when both are equal expressions */
function pair(ex: Exercise): { left: string; right: string; value: E } | null {
  const spans = [...ex.statement.matchAll(/\$([^$]+)\$/g)]
  if (ex.fields.length !== 1 || spans.length !== 1 || !['expression', 'number'].includes(ex.fields[0].type)) return null
  const left = spans[0][1].replace(/^\s*[A-Z]\s*=/, '').trim()
  try {
    const value = stored(ex.fields[0].answer)
    return equal(parseLatex(left), value) ? { left: `$${left}$`, right: `$${dsl.latex(value)}$`, value } : null
  } catch {
    return null
  }
}

export function matchPairs(templates: Template[], rng: Rng, avoid: Obj): Game | null {
  const pairs: { left: string; right: string; value: E }[] = []
  for (let i = 0; i < 40 && pairs.length < 4 && templates.length; i++) {
    let ex: Exercise
    try {
      ex = draw(rng.choice(templates), rng)
    } catch {
      continue
    }
    const p = pair(ex)
    if (p && JSON.stringify(ex.params) !== JSON.stringify(avoid) && pairs.every((q) => p.left !== q.left && !equal(p.value, q.value))) pairs.push(p)
  }
  if (pairs.length < 4) return null
  const order = rng.shuffle([0, 1, 2, 3])
  return {
    shown: { type: 'match_pairs', left: pairs.map((p) => p.left), right: order.map((i) => pairs[i].right), prompt: 'Relie les expressions égales.' },
    secret: { pairs: pairs.map((_, i) => [i, order.indexOf(i)]) },
  }
}

const ints = (v: unknown): v is number[] => Array.isArray(v) && v.every(Number.isInteger)

/** null when the result is unreadable */
export function judge(kind: string, secret: Obj, result: unknown): { ok: boolean; explain: string } | null {
  const given = (result ?? {}) as Obj
  if (kind === 'find_mistake') {
    if (!Number.isInteger(given.line)) return null
    return { ok: given.line === secret.line, explain: `${secret.explain} Ligne juste : ${secret.right}` }
  }
  if (kind === 'order_steps') {
    const { order } = given
    const lines = secret.lines as string[]
    if (!ints(order) || order.length !== lines.length || !lines.every((_, i) => order.includes(i))) return null
    return {
      ok: order.every((i, k) => lines[i] === (secret.correct as string[])[k]),
      explain: 'Relis les étapes : chaque ligne vient de la précédente.',
    }
  }
  const { pairs } = given
  if (!Array.isArray(pairs) || !pairs.every((p) => ints(p) && p.length === 2)) return null
  const key = (list: unknown[]) => list.map(String).sort().join(';')
  return { ok: key(pairs) === key(secret.pairs as unknown[]), explain: 'Développe ou calcule chaque expression de gauche pour vérifier.' }
}
