// Safe evaluator for the expressions written in packs. Templates may be written by an AI: nothing here runs code,
// and every result is bounded in size. Syntax: a small part of Python (the packs were written for it).
import {
  absolute, add, approx, bits, coeffMul, decimal, floor, fromApprox, gcd, HALF, introot, isInt, isNumber, MINUS, mul, neg, num, numbers,
  ONE, PI, pow, radd, rmul, same, sign, sub, sym, trig, walk, type E, type Num,
} from './expr.ts'
import { latex as toLatex } from './latex.ts'
import { asConstant, cancelFrac, countTerms, expand, factorPoly, fromPoly, isZero, rationalize, toFrac, type Poly } from './poly.ts'
import { rawMul } from './expr.ts'

export const MAX_BITS = 1000
const MAX_EXPONENT = 50n
export const MAX_NODES = 250
const MAX_TERMS = 500

export class DSLError extends Error {}
export type Value = E | boolean | string
export type Names = Record<string, Value | number>

const fail = (message: string): never => {
  throw new DSLError(message)
}
const big = (n: bigint) => (n < 0n ? -n : n)
const numBits = (n: Num) => Math.max(bits(n.p), bits(n.q))
export const isExpr = (v: unknown): v is E => typeof v === 'object' && v !== null && 'k' in v

export function bounded(e: E, maxNodes = MAX_NODES): E {
  let i = 0
  for (const n of walk(e)) {
    if (i++ > maxNodes) fail('expression trop grande')
    if (n.k === 'n' && numBits(n) > MAX_BITS) fail('nombre trop grand')
    if (n.k === 'pow' && big(n.e.p) > MAX_EXPONENT * n.e.q) fail('exposant non autorisé')
  }
  return e
}

export function power(base: E, exp: E): E {
  if (exp.k !== 'n' || big(exp.p) > MAX_EXPONENT * exp.q || exp.q > 12n) return fail('exposant non autorisé')
  if (exp.p < 0n && base.k === 'n' && !base.p) fail('division par zéro')
  const size = Math.max(1, ...numbers(base).map(numBits))
  if (size * Number(big(exp.p)) > 2 * MAX_BITS) fail('nombre trop grand')
  return pow(base, exp)
}

const expr = (v: Value): E => (isExpr(v) ? v : fail('nombre attendu'))
function int(v: Value): bigint {
  const e = expr(v)
  return isInt(e) ? e.p : fail('entier attendu')
}
function real(v: Value): E {
  const e = expr(v)
  return isNumber(e) && approx(e) !== null ? e : fail('nombre réel attendu')
}
function expandable(v: Value): E {
  const e = expr(v)
  return countTerms(e, MAX_TERMS) > MAX_TERMS ? fail('développement trop grand') : e
}

function root(v: Value): E {
  const e = expr(v)
  if (isNumber(e) && sign(e) === -1) fail("racine d'un nombre négatif")
  return power(e, HALF)
}

function factor(v: Value): E {
  const e = expandable(v)
  for (const n of walk(e)) if (n.k === 'pow' && big(n.e.p) > 12n * n.e.q) fail('factorisation trop grande')
  if (countTerms(e, 60) > 60) fail('factorisation trop grande')
  const [n, d] = cancelFrac(toFrac(e))
  if (!n.size) return num(0)
  const build = (p: Poly) => factorPoly(p)
  const top = build(n)
  const bottom = asConstant(d) ? { c: asConstant(d)!, factors: [] } : build(d)
  const c = rmul(top.c, num(bottom.c.q, bottom.c.p))
  const parts = [...top.factors.map(([p, k]) => pow(fromPoly(p), k)), ...bottom.factors.map(([p, k]) => pow(fromPoly(p), num(-k.p, k.q)))]
  const flat: E[] = []
  let k = c
  for (const x of parts) {
    const [a, rest] = coeffMul(x)
    k = rmul(k, a)
    flat.push(...(rest.k === 'mul' ? rest.a : rest.k === 'n' ? [] : [rest]))
  }
  return rawMul(k, flat)
}

function simplify(v: Value): E {
  const e = expandable(v)
  const [n, d] = isNumber(e) ? rationalize(toFrac(e)) : cancelFrac(toFrac(e))
  if (d.size === 1 && asConstant(d)) return expand(fromPoly(n).k === 'n' && !n.size ? num(0) : mul(fromPoly(n), pow(asConstant(d)!, MINUS)))
  return mul(fromPoly(n), pow(fromPoly(d), MINUS))
}

function roundTo(v: Value, places: Value): E {
  const n = int(places)
  if (n < 0n || n > 12n) fail('précision non autorisée')
  const e = real(v)
  const x = e.k === 'n' ? e : fromApprox(approx(e)!)
  const scale = 10n ** n
  return num(floor(radd(rmul(x, num(scale)), HALF)), scale)
}

/** Value as inserted in a text: strings as they are, numbers and expressions as LaTeX. */
export function latex(v: Value): string {
  if (typeof v === 'string') return v
  return typeof v === 'boolean' ? fail('valeur non affichable') : toLatex(v)
}
const compact = (v: Value) => latex(expr(v)).replaceAll('- ', '-')
const plus = (text: string) => (text.startsWith('-') ? text : '+' + text)

function paren(v: Value): string {
  const text = compact(v)
  if (!text.startsWith('-')) return text
  return text.includes('\\frac') ? `\\left(${text}\\right)` : `(${text})`
}

function dec(v: Value): string {
  const e = real(v)
  if (e.k !== 'n') return fail('dec attend un décimal')
  let places = 0
  while (10n ** BigInt(places) % e.q) if (++places > 60) fail('écriture décimale illimitée')
  const digits = ((big(e.p) * 10n ** BigInt(places)) / e.q).toString().padStart(places + 1, '0')
  const s = e.p < 0n ? '-' : ''
  return places ? `${s}${digits.slice(0, -places)}{,}${digits.slice(-places)}` : s + digits
}

function term(c: Value, name: Value): string {
  if (typeof name !== 'string') return fail('term attend un nom entre guillemets')
  const e = expr(c)
  if (e.key === '0') return '0'
  if (e.key === '1') return name
  if (e.key === '-1') return '-' + name
  return (e.k === 'add' ? `\\left(${compact(e)}\\right)` : compact(e)) + name
}

function extreme(wanted: number) {
  return (...v: Value[]) => v.map(real).reduce((a, b) => (sign(sub(b, a)) === wanted ? b : a))
}

type Fn = [(...v: Value[]) => Value, number?]
export const FUNCTIONS = new Map<string, Fn>(Object.entries({
  sqrt: [root, 1],
  expand: [(v) => expand(expandable(v)), 1],
  factor: [factor, 1],
  simplify: [simplify, 1],
  abs: [(v) => absolute(expr(v)), 1],
  gcd: [(a, b) => num(gcd(int(a), int(b))), 2],
  lcm: [(a, b) => (int(a) && int(b) ? num(big(int(a) * int(b)) / gcd(int(a), int(b))) : num(0)), 2],
  min: [extreme(-1)],
  max: [extreme(1)],
  Rational: [(a, b = ONE, ...more) => (more.length ? fail("mauvais nombre d'arguments : Rational") : mul(power(expr(b), MINUS), expr(a)))],
  cos_deg: [(v) => trig('cos', real(v)), 1],
  sin_deg: [(v) => trig('sin', real(v)), 1],
  tan_deg: [(v) => trig('tan', real(v)), 1],
  round_to: [roundTo, 2],
  is_square: [(n) => int(n) >= 0n && introot(int(n), 2n) ** 2n === int(n), 1],
  int_sqrt: [(n) => (int(n) >= 0n ? num(introot(int(n), 2n)) : fail('int_sqrt négatif')), 1],
  signed: [(v) => plus(compact(v)), 1],
  paren: [paren, 1],
  dec: [dec, 1],
  term: [term, 2],
  sterm: [(c, name) => plus(term(c, name)), 2],
  rel: [(a, b) => (compare('==', a, b) ? '=' : compare('<', a, b) ? '<' : '>'), 2],
} satisfies Record<string, Fn>))

/** A function of the pack language, used from the code */
export const call = (name: string, ...args: Value[]): Value => FUNCTIONS.get(name)![0](...args)

function compare(op: string, a: Value, b: Value): boolean {
  if (op === '==' || op === '!=') {
    const equal = isExpr(a) && isExpr(b) ? same(a, b) || isZero(expandable(sub(a, b))) : a === b
    return equal === (op === '==')
  }
  const d = sub(real(a), real(b))
  const s = isZero(d) ? 0 : sign(d)!
  return op === '<' ? s < 0 : op === '<=' ? s <= 0 : op === '>' ? s > 0 : s >= 0
}

// ---------------------------------------------------------------- syntax

type Token = { t: 'num' | 'name' | 'str' | 'op' | 'end'; v: string }
const TOKEN = /\s+|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)(?![A-Za-z_0-9])|([rR]?)('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")|([A-Za-z_][A-Za-z_0-9]*)|(\*\*|==|!=|<=|>=|[-+*/()<>,])/gy
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"' }

function tokens(src: string): Token[] {
  const out: Token[] = []
  TOKEN.lastIndex = 0
  while (TOKEN.lastIndex < src.length) {
    const m = TOKEN.exec(src)
    if (!m) return fail('syntaxe non autorisée')
    if (m[1]) out.push({ t: 'num', v: m[1] })
    else if (m[3]) {
      const body = m[3].slice(1, -1)
      out.push({ t: 'str', v: m[2] ? body : body.replace(/\\(.)/g, (all, c: string) => ESCAPES[c] ?? all) })
    } else if (m[4]) out.push({ t: 'name', v: m[4] })
    else if (m[5]) out.push({ t: 'op', v: m[5] })
  }
  return [...out, { t: 'end', v: '' }]
}

const truth = (v: Value) => (isExpr(v) ? v.key !== '0' : Boolean(v))

/** Reads and computes at the same time. `skip` reads without computing (right side of "and", "or"). */
class Evaluator {
  i = 0
  skip = false
  tokens: Token[]
  names: Names
  maxNodes: number

  constructor(src: string, names: Names, maxNodes: number) {
    this.tokens = tokens(src)
    this.names = names
    this.maxNodes = maxNodes
  }
  is(...values: string[]) {
    const t = this.tokens[this.i]
    return (t.t === 'op' || t.t === 'name') && values.includes(t.v)
  }
  next = () => this.tokens[this.i++]
  expect(v: string) {
    if (!this.is(v)) fail('syntaxe non autorisée')
    this.i++
  }
  done(make: () => Value): Value {
    if (this.skip) return ONE
    const v = make()
    if (isExpr(v)) bounded(v, this.maxNodes)
    else if (typeof v === 'string' && v.length > 2000) fail('texte trop long')
    return v
  }

  logic(word: 'or' | 'and'): Value {
    const below = () => (word === 'or' ? this.logic('and') : this.not())
    const first = below()
    if (!this.is(word)) return first
    let result = truth(first)
    const outer = this.skip
    while (this.is(word)) {
      this.i++
      if (result === (word === 'or')) this.skip = true
      const v = below()
      if (!this.skip) result = truth(v)
    }
    this.skip = outer
    return this.done(() => result)
  }
  not(): Value {
    if (!this.is('not')) return this.comparison()
    this.i++
    const v = this.not()
    return this.done(() => !truth(v))
  }
  comparison(): Value {
    let left = this.sum()
    if (!this.is('==', '!=', '<', '<=', '>', '>=')) return left
    let result = true
    const outer = this.skip
    while (this.is('==', '!=', '<', '<=', '>', '>=')) {
      const op = this.next().v
      const right = this.sum()
      if (!this.skip && !compare(op, left, right)) {
        result = false
        this.skip = true
      }
      left = right
    }
    this.skip = outer
    return this.done(() => result)
  }
  sum(): Value {
    let left = this.product()
    while (this.is('+', '-')) {
      const op = this.next().v
      const a = left
      const b = this.product()
      left = this.done(() => (op === '+' ? add(expr(a), expr(b)) : sub(expr(a), expr(b))))
    }
    return left
  }
  product(): Value {
    let left = this.unary()
    while (this.is('*', '/')) {
      const op = this.next().v
      const a = left
      const b = this.unary()
      left = this.done(() => (op === '*' ? mul(expr(a), expr(b)) : mul(expr(a), power(expr(b), MINUS))))
    }
    return left
  }
  unary(): Value {
    if (!this.is('-', '+')) return this.power()
    const op = this.next().v
    const v = this.unary()
    return this.done(() => (op === '-' ? neg(expr(v)) : expr(v)))
  }
  power(): Value {
    const base = this.atom()
    if (!this.is('**')) return base
    this.i++
    const exp = this.unary()
    return this.done(() => power(expr(base), expr(exp)))
  }
  atom(): Value {
    const t = this.next()
    if (t.t === 'op' && t.v === '(') {
      const v = this.logic('or')
      this.expect(')')
      return v
    }
    if (t.t === 'str') return this.done(() => t.v)
    if (t.t === 'num') {
      return this.done(() => {
        if (/^0\d/.test(t.v) && /^\d+$/.test(t.v) && Number(t.v)) fail('nombre non autorisé')
        if (/^\d+$/.test(t.v)) return num(BigInt(t.v))
        return Number.isFinite(Number(t.v)) ? decimal(String(Number(t.v))) : fail('nombre non autorisé')
      })
    }
    if (t.t !== 'name') return fail('syntaxe non autorisée')
    if (!this.is('(')) return this.done(() => this.name(t.v))
    this.i++
    const fn = FUNCTIONS.get(t.v)
    if (!fn) return fail('fonction non autorisée')
    const args: Value[] = []
    while (!this.is(')')) {
      args.push(this.logic('or'))
      if (this.is(',')) this.i++
      else break
    }
    this.expect(')')
    if (!args.length || args.length > 8 || (fn[1] && args.length !== fn[1])) fail(`mauvais nombre d'arguments : ${t.v}`)
    return this.done(() => fn[0](...args))
  }
  name(name: string): Value {
    if (Object.hasOwn(this.names, name)) {
      const v = this.names[name]
      return typeof v === 'number' ? num(v) : v
    }
    if (name === 'True' || name === 'False') return name === 'True'
    if (name === 'pi') return PI
    return /^[A-Za-z]$/.test(name) ? sym(name) : fail(`nom inconnu : ${name.slice(0, 40)}`)
  }
}

/** An expression, a boolean or a text. Throws DSLError for anything else. */
export function evaluate(src: unknown, names: Names = {}, maxLen = 300, maxNodes = MAX_NODES): Value {
  const text = typeof src === 'number' && Number.isSafeInteger(src) ? String(src) : src
  if (typeof text !== 'string' || text.length > maxLen) return fail('expression absente ou trop longue')
  try {
    const run = new Evaluator(text.trim(), names, maxNodes)
    const v = run.logic('or')
    if (run.tokens[run.i].t !== 'end') fail('syntaxe non autorisée')
    return v
  } catch (e) {
    if (e instanceof DSLError) throw e
    throw new DSLError(`expression invalide (${(e as Error).message})`)
  }
}

/** Same, when only a number or an expression makes sense */
export const evaluateExpr = (src: unknown, names: Names = {}, maxLen = 300, maxNodes = MAX_NODES) =>
  expr(evaluate(src, names, maxLen, maxNodes))

export const render = (text: string, names: Names) =>
  text.replace(/<<([^]+?)>>/g, (_, src: string) => latex(evaluate(src, names)).replaceAll('- ', '-'))

/** Text that evaluate() turns back into the same value; used to store answers. */
export function toDsl(e: E): string {
  switch (e.k) {
    case 'n': return e.q !== 1n ? `Rational(${e.p},${e.q})` : e.p < 0n ? `(${e.p})` : `${e.p}`
    case 's': return e.name
    case 'pi': return 'pi'
    case 'add': return '(' + e.a.map(toDsl).join(' + ') + ')'
    case 'mul': return '(' + e.a.map(toDsl).join('*') + ')'
    case 'pow': return `(${toDsl(e.b)})**(${toDsl(e.e)})`
    case 'fn': return `${e.f === 'abs' ? 'abs' : e.f + '_deg'}(${toDsl(e.x)})`
  }
}
