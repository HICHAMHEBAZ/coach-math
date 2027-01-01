// Reads the pupil's LaTeX into a small tree, then checks the value (exact algebra) and the form (the tree).
import {
  absolute, add, approx, coeffMul, factorint, gcd, isInt, MathsError, MINUS, mul, neg, num, numbers, ONE, PI, rcmp, same, sign, sub, sym,
  symbols as lettersOf, decimal, type E, type Num,
} from './expr.ts'
import * as dsl from './dsl.ts'
import { countTerms, isZero } from './poly.ts'

const MAX_INPUT = 200
const EXPAND_CAP = 2000

export class ParseError extends Error {}

export type Mistake = { when: unknown; tag: string; say: string }
export type Field = {
  id?: string
  type?: string
  answer?: unknown
  form?: string | null
  options?: string[]
  tolerance?: number | string | null
  mistakes?: Mistake[] | null
  [key: string]: unknown
}
export type Verdict = { correct: boolean; reason: 'illisible' | 'forme' | null; mistake: Mistake | null }
const verdict = (correct: boolean, reason: Verdict['reason'] = null, mistake: Mistake | null = null): Verdict => ({ correct, reason, mistake })

export type Tree =
  | { t: 'num'; v: Num; dec: boolean }
  | { t: 'sym'; name: string }
  | { t: 'pi' }
  | { t: 'neg'; a: Tree }
  | { t: 'add' | 'mul'; list: Tree[] }
  | { t: 'div' | 'pow'; a: Tree; b: Tree }
  | { t: 'root'; index: Tree; a: Tree }

// ---------------------------------------------------------------- reading

const COMMANDS: Record<string, string> = {
  '\\cdot': '*', '\\times': '*', '\\div': '/', '\\ast': '*', '\\colon': '/', '\\lbrack': '(', '\\rbrack': ')',
  '\\frac': 'frac', '\\dfrac': 'frac', '\\tfrac': 'frac', '\\sqrt': 'sqrt', '\\pi': 'pi',
}
const CHARS: Record<string, string> = {
  '−': '-', '–': '-', '×': '*', '·': '*', '⋅': '*', '÷': '/', ':': '/', '[': '[', ']': ']', '+': '+', '-': '-', '*': '*',
  '/': '/', '^': '^', '(': '(', ')': ')', '{': '{', '}': '}', π: 'pi', '√': 'sqrt',
}

const clean = (s: string) => s
  .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => '^{' + [...m].map((c) => '0123456789-'['⁰¹²³⁴⁵⁶⁷⁸⁹⁻'.indexOf(c)]).join('') + '}')
  .replaceAll('{,}', '.')
  .replace(/(?<=\d),(?=\d)/g, '.')
  .replace(/\\(?:left|right)(?![A-Za-z])/g, '')
  .replace(/\\[,;:! ]|\\q?quad(?![A-Za-z])|~/g, ' ')
  .replace(/\\(?:mathrm|mathit|operatorname)\s*\{([^{}]*)\}/g, ' $1 ')

function tokenize(s: string): [string, string][] {
  const out: [string, string][] = []
  for (const m of clean(s).matchAll(/\s+|(\d+(?:\.\d+)?|\.\d+)|(sqrt|[A-Za-z])|(\\[A-Za-z]+)|([^])/gu)) {
    const [, number, word, command, char] = m
    if (number) out.push(['num', number])
    else if (word) out.push([word === 'sqrt' ? 'sqrt' : 'sym', word])
    else if (command || char) {
      const kind = command ? COMMANDS[command] : Object.hasOwn(CHARS, char) ? CHARS[char] : undefined
      if (!kind) throw new ParseError(command ? 'commande inconnue' : 'caractère inconnu')
      out.push([kind, command ?? char])
    }
  }
  return out
}

const STARTS = ['num', 'sym', 'pi', 'sqrt', 'frac', '(', '[', '{']
const CLOSING: Record<string, string> = { '(': ')', '[': ']', '{': '}' }
const product = (a: Tree, b: Tree): Tree => ({ t: 'mul', list: [...(a.t === 'mul' ? a.list : [a]), b] })

class Parser {
  i = 0
  depth = 0
  tokens: [string, string][]
  constructor(tokens: [string, string][]) {
    this.tokens = tokens
  }
  peek = () => this.tokens[this.i]?.[0]
  take(kind?: string): string {
    const t = this.tokens[this.i]
    if (!t || (kind && t[0] !== kind)) throw new ParseError('expression incomplète')
    this.i++
    return t[1]
  }
  expr(): Tree {
    if (++this.depth > 40) throw new ParseError("trop d'imbrications")
    const list = [this.term()]
    while (this.peek() === '+' || this.peek() === '-') {
      const minus = this.peek() === '-'
      this.i++
      const t = this.term()
      list.push(minus ? { t: 'neg', a: t } : t)
    }
    this.depth--
    return list.length === 1 ? list[0] : { t: 'add', list }
  }
  signs(): boolean {
    let negatives = 0
    let count = 0
    for (; this.peek() === '+' || this.peek() === '-'; this.i++, count++) if (this.peek() === '-') negatives++
    if (count > 3) throw new ParseError('trop de signes')
    return negatives % 2 === 1
  }
  term(): Tree {
    const negative = this.signs()
    let node = this.factor()
    for (;;) {
      const kind = this.peek()
      if (kind === '*') {
        this.take()
        node = product(node, this.signedFactor())
      } else if (kind === '/') {
        this.take()
        node = { t: 'div', a: node, b: this.signedFactor() }
      } else if (kind && STARTS.includes(kind)) {
        if (kind === 'num') throw new ParseError('nombre mal placé')
        const other = this.factor()
        // 2\frac{1}{2} would silently mean 2 × 1/2; refuse instead of misreading a mixed number
        if (node.t === 'num' && kind === 'frac' && !hasLetter(other)) throw new ParseError('écriture ambiguë')
        node = product(node, other)
      } else break
    }
    return negative ? { t: 'neg', a: node } : node
  }
  signedFactor(): Tree {
    const negative = this.signs()
    const node = this.factor()
    return negative ? { t: 'neg', a: node } : node
  }
  factor(): Tree {
    const node = this.atom()
    const exponents: Tree[] = []
    while (this.peek() === '^') {
      this.take()
      if (this.peek() === '{') exponents.push(this.group())
      else {
        const negative = this.signs()
        const exp = this.atom()
        exponents.push(negative ? { t: 'neg', a: exp } : exp)
      }
      if (exponents.length > 3) throw new ParseError("trop d'exposants")
    }
    return exponents.length ? { t: 'pow', a: node, b: exponents.reduceRight((b, a) => ({ t: 'pow', a, b })) } : node
  }
  group(): Tree {
    const opening = this.take()
    const node = this.expr()
    this.take(CLOSING[opening] ?? '?')
    return node
  }
  /** \frac12 and \sqrt2: a braced group or a single character */
  shortArg(): Tree {
    const kind = this.peek()
    if (kind === '{' || kind === '(' || kind === '[') return this.group()
    if (kind !== 'num') return this.atom()
    const text = this.tokens[this.i][1]
    if (!/^\d/.test(text)) throw new ParseError('argument illisible')
    if (text.length > 1) this.tokens[this.i] = ['num', text.slice(1)]
    else this.i++
    return { t: 'num', v: num(BigInt(text[0])), dec: false }
  }
  atom(): Tree {
    const kind = this.peek()
    if (kind === 'num') {
      const text = this.take()
      return { t: 'num', v: decimal(text), dec: text.includes('.') }
    }
    if (kind === 'sym') return { t: 'sym', name: this.take() }
    if (kind === 'pi') {
      this.take()
      return { t: 'pi' }
    }
    if (kind === '(' || kind === '[' || kind === '{') return this.group()
    if (kind === 'frac') {
      this.take()
      const a = this.shortArg()
      return { t: 'div', a, b: this.shortArg() }
    }
    if (kind === 'sqrt') {
      this.take()
      const index: Tree = this.peek() === '[' ? this.group() : { t: 'num', v: num(2), dec: false }
      return { t: 'root', index, a: this.shortArg() }
    }
    throw new ParseError('expression incomplète')
  }
}

export function parseTree(s: unknown): Tree {
  if (typeof s !== 'string' || s.length > MAX_INPUT || !s.trim()) throw new ParseError('saisie vide ou trop longue')
  const parser = new Parser(tokenize(s))
  const node = parser.expr()
  if (parser.i !== parser.tokens.length) throw new ParseError('expression mal formée')
  return node
}

function value(node: Tree): E {
  switch (node.t) {
    case 'num': return node.v
    case 'sym': return sym(node.name)
    case 'pi': return PI
    case 'neg': return neg(value(node.a))
    case 'add': return dsl.bounded(add(...node.list.map(value)), 400)
    case 'mul': return node.list.reduce((r: E, n) => dsl.bounded(mul(r, value(n)), 400), ONE)
    case 'div': return dsl.bounded(mul(value(node.a), dsl.power(value(node.b), MINUS)), 400)
    case 'pow': return dsl.bounded(dsl.power(value(node.a), value(node.b)), 400)
    case 'root': {
      const index = value(node.index)
      if (!isInt(index) || index.p < 2n || index.p > 12n) throw new ParseError('indice de racine')
      return dsl.bounded(dsl.power(value(node.a), num(1n, index.p)), 400)
    }
  }
}

export function read(s: unknown): [Tree, E] {
  const tree = parseTree(s)
  try {
    return [tree, value(tree)]
  } catch (e) {
    if (e instanceof ParseError) throw e
    throw new ParseError('expression impossible à calculer')
  }
}
export const parseLatex = (s: unknown): E => read(s)[1]

// ---------------------------------------------------------------- equality

/** Exact equality: true only when the difference is exactly zero. */
export function equal(a: E, b: E): boolean {
  if (same(a, b)) return true
  const diff = sub(a, b)
  if (diff.k === 'n') return !diff.p
  const s = sign(diff)
  if (s === 1 || s === -1 || countTerms(diff, EXPAND_CAP) > EXPAND_CAP) return false
  try {
    return isZero(diff)
  } catch (e) {
    if (e instanceof MathsError) return false
    throw e
  }
}

// ---------------------------------------------------------------- forms

const kids = (n: Tree): Tree[] => {
  switch (n.t) {
    case 'add': case 'mul': return n.list
    case 'div': case 'pow': return [n.a, n.b]
    case 'root': return [n.index, n.a]
    case 'neg': return [n.a]
    default: return []
  }
}
const hasLetter = (n: Tree): boolean => n.t === 'sym' || kids(n).some(hasLetter)
function bare(n: Tree): Tree {
  while (n.t === 'neg') n = n.a
  return n
}
function termsOf(n: Tree): Tree[] {
  n = bare(n)
  return n.t === 'add' ? n.list.flatMap(termsOf) : [n]
}
function literal(n: Tree): bigint | null {
  n = bare(n)
  return n.t === 'num' && !n.dec && n.v.q === 1n ? n.v.p : null
}

type Part = ['number' | 'surd' | 'symbol', string]
/** Factors of one reduced term, or null when the term still needs work */
function monomial(node: Tree): Part[] | null {
  const n = bare(node)
  switch (n.t) {
    case 'num': return [['number', '']]
    case 'pi': return [['surd', 'pi']]
    case 'sym': return [['symbol', n.name]]
    case 'root': return literal(n.a) !== null ? [['surd', 'root']] : null
    case 'pow': return n.a.t === 'sym' && literal(n.b) !== null ? [['symbol', n.a.name]] : null
    case 'mul': {
      const parts = n.list.map(monomial)
      return parts.includes(null) ? null : parts.flatMap((p) => p!)
    }
    case 'div': {
      const top = monomial(n.a)
      const bottom = literal(n.b)
      if (!top || bottom === null || bottom === 1n) return null
      return top.some(([k]) => k === 'number') ? top : [...top, ['number', '']]
    }
    default: return null
  }
}

const likeTerms = (terms: Tree[]) => new Set(terms.map((t) => coeffMul(value(t))[1].key)).size !== terms.length

function expanded(tree: Tree): boolean {
  const terms = termsOf(tree)
  for (const t of terms) {
    const factors = monomial(t)
    if (!factors) return false
    const letters = factors.filter(([k]) => k === 'symbol').map(([, name]) => name)
    if (factors.filter(([k]) => k === 'number').length > 1 || new Set(letters).size !== letters.length) return false
    if (terms.length > 1 && value(t).key === '0') return false
  }
  return !likeTerms(terms)
}

function factored(tree: Tree): boolean {
  let n = bare(tree)
  if (n.t === 'div' && !hasLetter(n.b)) n = bare(n.a)
  if (n.t === 'pow') return hasLetter(n.a) && value(n.b).key !== '1'
  if (n.t !== 'mul') return false
  if (n.list.some((f) => !hasLetter(f) && absolute(value(f)).key === '1')) return false
  return n.list.some(hasLetter)
}

function irreducible(tree: Tree): boolean {
  const n = bare(tree)
  if (n.t === 'num') return !n.dec
  if (n.t !== 'div' || n.b.t === 'neg' || value(n.b).key === '1') return false
  const [a, b] = [literal(n.a), literal(n.b)]
  if (a !== null && b !== null) return gcd(a, b) === 1n
  const terms = [...termsOf(n.a), ...termsOf(n.b)]
  if (terms.some((t) => !monomial(t))) return false
  const coefficients = terms.map((t) => coeffMul(value(t))[0])
  return coefficients.every(isInt) && coefficients.reduce((g, c) => gcd(g, c.p), 0n) === 1n
}

const squareFree = (n: bigint) => n > 1n && n < 10n ** 12n && factorint(n).every(([, e]) => e === 1n)

/** [how many numbers, radicands] of a product such as a·√b / c, or null */
function rootTerm(node: Tree): [number, bigint[]] | null {
  const n = bare(node)
  if (n.t === 'num') return n.dec ? null : [1, []]
  if (n.t === 'root') {
    const inside = n.a.t === 'num' ? literal(n.a) : null
    return value(n.index).key === '2' && inside !== null && squareFree(inside) ? [0, [inside]] : null
  }
  if (n.t === 'mul') {
    const parts = n.list.map(rootTerm)
    return parts.includes(null) ? null : [parts.reduce((s, p) => s + p![0], 0), parts.flatMap((p) => p![1])]
  }
  if (n.t === 'div') {
    const top = rootTerm(n.a)
    const bottom = literal(n.b)
    if (!top || bottom === null || bottom === 1n) return null
    const a = bare(n.a)
    if (top[0] && a.t === 'num' && gcd(a.v.p, bottom) !== 1n) return null
    return [Math.max(top[0], 1), top[1]]
  }
  return null
}

function simplifiedRoot(tree: Tree): boolean {
  let n = bare(tree)
  if (n.t === 'div' && bare(n.a).t === 'add') {
    if (literal(n.b) === null) return false
    n = bare(n.a)
  }
  const terms = termsOf(n)
  return terms.every((t) => {
    const parts = rootTerm(t)
    return parts !== null && parts[0] <= 1 && parts[1].length <= 1
  }) && !likeTerms(terms)
}

const hasRoot = (n: Tree): boolean => n.t === 'root' || (n.t === 'pow' && !isInt(value(n.b))) || kids(n).some(hasRoot)

function rationalDenominator(n: Tree): boolean {
  if (n.t === 'div' && hasRoot(n.b)) return false
  if (n.t === 'pow' && hasRoot(n.a) && sign(value(n.b)) === -1) return false
  if (n.t === 'root' && numbers(value(n.a)).some((q) => q.q !== 1n)) return false
  return kids(n).every(rationalDenominator)
}

function scientific(tree: Tree): boolean {
  const powerOfTen = (n: Tree) => n.t === 'pow' && n.a.t === 'num' && n.a.v.key === '10' && isInt(value(n.b))
  const n = bare(tree)
  if (powerOfTen(n)) return true
  if (n.t !== 'mul' || n.list.length !== 2) return false
  const a = bare(n.list[0])
  return a.t === 'num' && rcmp(a.v, ONE) >= 0 && rcmp(a.v, num(10)) < 0 && powerOfTen(n.list[1])
}

function powerForm(tree: Tree): boolean {
  const n = bare(tree)
  if (n.t !== 'pow' || literal(n.b) === null) return false
  const base = bare(n.a)
  if (base.t === 'div') return literal(base.a) !== null && literal(base.b) !== null
  return base.t === 'num' || base.t === 'sym'
}

export const FORMS: Record<string, (tree: Tree) => boolean> = {
  expanded, factored, irreducible, simplified_root: simplifiedRoot, rational_denominator: rationalDenominator, scientific, power: powerForm,
}
const formOk = (form: string | null | undefined, tree: Tree) => {
  if (!form) return true
  try {
    return FORMS[form](tree)
  } catch {
    return false // a part that cannot be computed is not a finished form
  }
}

// ---------------------------------------------------------------- check

export const stored = (src: unknown): E => (dsl.isExpr(src) ? src : dsl.evaluateExpr(String(src), {}, 5000, 600))

/** Pupils often write "x = 3" or "A = ..."; the left side is not part of the answer. */
function prepare(given: unknown): string {
  if (typeof given === 'number') given = String(given)
  if (typeof given !== 'string') throw new ParseError('saisie absente')
  return given.replace(/^\s*[A-Za-z]\s*=/, '')
}

export function sameValue(field: Field, v: E, expected: E): boolean {
  if (!field.tolerance || field.type !== 'number') return equal(v, expected)
  if (lettersOf(v).length) return false
  const gap = approx(sub(v, expected))
  const limit = approx(mul(decimal(String(field.tolerance)), add(ONE, num(1, 1000000000))))!
  return gap !== null && (gap < 0n ? -gap : gap) <= limit
}

export function matchSet(values: E[], expected: E[]): boolean {
  const left = [...expected]
  for (const v of values) {
    const i = left.findIndex((e) => equal(v, e))
    if (i < 0) return false
    left.splice(i, 1)
  }
  return !left.length
}

const mistake = (field: Field, matches: (when: unknown) => boolean) => (field.mistakes ?? []).find((m) => matches(m.when)) ?? null

function checkChoice(field: Field, answer: unknown): Verdict {
  if (typeof answer === 'string' && /^\s*\d+\s*$/.test(answer)) answer = Number(answer)
  if (typeof answer !== 'number' || !Number.isInteger(answer) || answer < 0 || answer >= (field.options ?? []).length) return verdict(false, 'illisible')
  return answer === field.answer ? verdict(true) : verdict(false, null, mistake(field, (w) => w === answer))
}

function checkOrder(field: Field, answer: unknown): Verdict {
  const options = field.options ?? []
  const complete = Array.isArray(answer) && answer.length === options.length && options.every((_, i) => answer.includes(i))
  if (!complete) return verdict(false, 'illisible')
  // compare texts, so that two identical lines are interchangeable
  return verdict(answer.every((i, k) => options[i] === options[(field.answer as number[])[k]]))
}

function checkSet(field: Field, answer: unknown): Verdict {
  let text = answer === null || answer === undefined ? '' : Array.isArray(answer) ? answer.map(String).join(';') : String(answer)
  text = text.replace(/\\(?:text|mathrm|textrm)\s*\{\s*et\s*\}/g, ';').replace(/\\(?:left|right)(?![A-Za-z])/g, '')
    .replace(/\\[{}]|\\lbrace|\\rbrace/g, '').replace(/^\s*S\s*=/, '').trim()
  if (text.startsWith('{') && text.endsWith('}')) text = text.slice(1, -1) // around the whole set, not those of a last \sqrt{5}
  let parts: [Tree, E][]
  try {
    if (text.length > MAX_INPUT) throw new ParseError('trop long')
    parts = text.split(/;|et/).map((p) => read(prepare(p)))
  } catch (e) {
    if (e instanceof ParseError) return verdict(false, 'illisible')
    throw e
  }
  const values = parts.map(([, v]) => v)
  if (matchSet(values, (field.answer as unknown[]).map(stored))) {
    return parts.every(([tree]) => formOk(field.form, tree)) ? verdict(true) : verdict(false, 'forme')
  }
  return verdict(false, null, mistake(field, (w) => Array.isArray(w) && matchSet(values, w.map(stored))))
}

export function check(field: Field, answer: unknown): Verdict {
  if (field.type === 'choice') return checkChoice(field, answer)
  if (field.type === 'order') return checkOrder(field, answer)
  if (field.type === 'set') return checkSet(field, answer)
  let tree: Tree
  let v: E
  try {
    ;[tree, v] = read(prepare(answer))
  } catch (e) {
    if (e instanceof ParseError) return verdict(false, 'illisible')
    throw e
  }
  if (sameValue(field, v, stored(field.answer))) return formOk(field.form, tree) ? verdict(true) : verdict(false, 'forme')
  return verdict(false, null, mistake(field, (w) => equal(v, stored(w))))
}
