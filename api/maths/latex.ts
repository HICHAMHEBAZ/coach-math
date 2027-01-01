// Writes an expression the way SymPy's latex() does: the packs were written and reviewed with those texts.
import {
  coeffMul, isNumber, mul, num, ONE, PI, pow, rawMul, rcmp, rneg, toNumber, type E, type Mul, type Num, type Pow,
} from './expr.ts'

type Key = (number | string | Num | Key)[]
const isNum = (x: unknown): x is Num => typeof x === 'object' && !Array.isArray(x)

function compare(a: Key[number], b: Key[number]): number {
  if (isNum(a) && isNum(b)) return rcmp(a, b)
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = compare(a[i], b[i])
      if (c) return c
    }
    return a.length - b.length
  }
  return a < b ? -1 : a > b ? 1 : 0
}

const CLASS: Record<E['k'], Key> = {
  n: [1, 0, 'Number'], s: [2, 0, 'Symbol'], pi: [2, 0, 'Pi'], mul: [3, 0, 'Mul'], add: [3, 1, 'Add'], pow: [3, 2, 'Pow'], fn: [4, 0, ''],
}
const FUNCTIONS = { sin: 20, cos: 21, tan: 22, abs: 90 }

function sortKey(e: E): Key {
  if (e.k === 'n') return [CLASS.n, [0, []], [], e]
  const [coeff, rest] = coeffMul(e)
  const [base, exp] = rest.k === 'pow' ? [rest.b, rest.e] : [rest, ONE]
  const args: Key = base.k === 'n' || base.k === 's' || base.k === 'pi' ? [base.key]
    : base.k === 'add' ? orderedTerms(base).map(sortKey) : base.k === 'mul' ? orderedFactors(base).map(sortKey)
      : base.k === 'fn' ? [sortKey(base.x)] : [sortKey(base.b), sortKey(base.e)]
  return [base.k === 'fn' ? [4, FUNCTIONS[base.f], base.f] : CLASS[base.k], [args.length, args], sortKey(exp), coeff]
}
const byKey = (a: E, b: E) => compare(sortKey(a), sortKey(b))

export const orderedFactors = (e: Mul): E[] => [...e.a].sort(byKey)

export function orderedTerms(e: E): E[] {
  if (e.k !== 'add') return [e]
  if (e.a.length === 2) {
    const [n, m] = e.a[0].k === 'n' || e.a[0].k === 'pi' ? e.a : [e.a[1], e.a[0]]
    if ((n.k === 'pi' || (n.k === 'n' && n.p > 0n)) && m.k === 'mul' && m.a.length === 2 && m.a[0].k === 'n' && m.a[0].p < 0n) {
      return [n, m]
    }
  }
  const gens = new Map<string, E>()
  const terms = e.a.map((term) => {
    let coeff = 1
    const powers = new Map<string, number>()
    for (const f of term.k === 'mul' ? term.a : [term]) {
      if (isNumber(f)) {
        coeff *= toNumber(f)
        continue
      }
      let base = f
      let exp = 1
      if (f.k === 'pow') {
        base = f.e.q === 1n ? f.b : pow(f.b, num(1n, f.e.q))
        exp = Number(f.e.p)
      }
      gens.set(base.key, base)
      powers.set(base.key, exp)
    }
    return { term, coeff, powers }
  })
  const order = [...gens.values()].sort(byKey).map((g) => g.key)
  return terms.sort((a, b) => {
    for (const g of order) {
      const d = (b.powers.get(g) ?? 0) - (a.powers.get(g) ?? 0)
      if (d) return d
    }
    return a.coeff - b.coeff
  }).map((t) => t.term)
}

const minus = (e: E) => (e.k === 'n' ? e.p < 0n : e.k === 'mul' && e.a[0].k === 'n' && e.a[0].p < 0n)
function opposite(e: E): E {
  const [c, rest] = coeffMul(e)
  return e.k === 'n' ? rneg(e) : rawMul(rneg(c), rest.k === 'mul' ? rest.a : [rest])
}
const paren = (s: string) => `\\left(${s}\\right)`

export function latex(e: E): string {
  switch (e.k) {
    case 'n': return e.q === 1n ? `${e.p}` : `${e.p < 0n ? '- ' : ''}\\frac{${e.p < 0n ? -e.p : e.p}}{${e.q}}`
    case 's': return e.name
    case 'pi': return '\\pi'
    case 'add': return orderedTerms(e).map((t, i) => {
      if (!i) return latex(t)
      return minus(t) ? ' - ' + latex(opposite(t)) : ' + ' + latex(t)
    }).join('')
    case 'mul': return product(e)
    case 'pow': return powerText(e)
    case 'fn': return fnText(e)
  }
}

function fnText(e: Extract<E, { k: 'fn' }>, exp = ''): string {
  if (e.f === 'abs') return `\\left|{${latex(e.x)}}\\right|` + (exp && `^{${exp}}`)
  return `\\${e.f}${exp && `^{${exp}}`}{\\left(${latex(mul(e.x, PI, num(1, 180)))} \\right)}`
}

function factorsText(e: E): string {
  if (e.k !== 'mul') return latex(e)
  let out = ''
  let last = ''
  orderedFactors(e).forEach((f, i) => {
    let t = latex(f)
    if (f.k === 'add' || (f.k === 'n' && i > 0 && f.p < 0n)) t = paren(t)
    if (out) out += /[0-9][} ]*$/.test(last) && /^(\d|\\frac{\d+}{\d+})/.test(t) ? ' \\cdot ' : ' '
    out += t
    last = t
  })
  return out
}

function product(e: Mul | Pow): string {
  let x: E = e
  let text = ''
  if (minus(e)) {
    text = '- '
    x = opposite(e)
  }
  const top: E[] = []
  const bottom: E[] = []
  let c = ONE
  let d = ONE
  for (const f of x.k === 'mul' ? x.a : [x]) {
    if (f.k === 'n') [c, d] = [num(f.p), num(f.q)]
    else if (f.k === 'pow' && f.e.p < 0n) bottom.push(pow(f.b, rneg(f.e)))
    else top.push(f)
  }
  if (!bottom.length && d.p === 1n) return text + factorsText(x)
  return `${text}\\frac{${factorsText(rawMul(c, top))}}{${factorsText(rawMul(d, bottom))}}`
}

function powerText(e: Pow): string {
  const { p, q } = e.e
  if (q !== 1n && (p === 1n || p === -1n)) {
    const root = q === 2n ? `\\sqrt{${latex(e.b)}}` : `\\sqrt[${q}]{${latex(e.b)}}`
    return p < 0n ? `\\frac{1}{${root}}` : root
  }
  if (p < 0n) return product(e)
  const exp = latex(e.e)
  if (e.b.k === 'fn') return fnText(e.b, exp)
  const plain = e.b.k === 's' || e.b.k === 'pi' || (e.b.k === 'n' && e.b.q === 1n && e.b.p >= 0n)
  return `${plain ? latex(e.b) : paren(latex(e.b))}^{${exp}}`
}
