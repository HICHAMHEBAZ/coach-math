// Exact expressions. Same automatic simplifications as SymPy, so texts and stored answers read the same.
// Exponents are always rational numbers; radicals are kept as integer^fraction.

export class MathsError extends Error {}

export type Num = { k: 'n'; p: bigint; q: bigint; key: string }
export type Sym = { k: 's'; name: string; key: string }
export type Pi = { k: 'pi'; key: string }
export type Add = { k: 'add'; a: E[]; key: string }
export type Mul = { k: 'mul'; a: E[]; key: string }
export type Pow = { k: 'pow'; b: E; e: Num; key: string }
export type Fn = { k: 'fn'; f: 'abs' | 'cos' | 'sin' | 'tan'; x: E; key: string } // trigonometry: x in degrees
export type E = Num | Sym | Pi | Add | Mul | Pow | Fn

const big = (n: bigint) => (n < 0n ? -n : n)
export const bits = (n: bigint) => (n === 0n ? 0 : big(n).toString(2).length)

export function gcd(a: bigint, b: bigint): bigint {
  a = big(a)
  b = big(b)
  while (b) [a, b] = [b, a % b]
  return a
}

export function num(p: bigint | number, q: bigint | number = 1n): Num {
  let a = BigInt(p)
  let b = BigInt(q)
  if (b === 0n) throw new MathsError('division par zéro')
  if (b < 0n) [a, b] = [-a, -b]
  const g = b === 1n ? 1n : gcd(a, b)
  if (g > 1n) [a, b] = [a / g, b / g]
  return { k: 'n', p: a, q: b, key: b === 1n ? `${a}` : `${a}/${b}` }
}
export const ZERO = num(0)
export const ONE = num(1)
export const MINUS = num(-1)
export const HALF = num(1, 2)
export const PI: Pi = { k: 'pi', key: 'pi' }
export const sym = (name: string): Sym => ({ k: 's', name, key: name })

/** Exact value of a decimal written in digits, such as 3.50 */
export function decimal(text: string): Num {
  const m = /^(-?)(\d*)(?:\.(\d*))?(?:e([+-]?\d{1,3}))?$/i.exec(text)
  if (!m || (!m[2] && !m[3])) throw new MathsError('nombre illisible')
  const digits = m[3] ?? ''
  const exp = Number(m[4] ?? 0) - digits.length
  const n = BigInt(m[1] + (m[2] ?? '') + digits)
  return exp >= 0 ? num(n * 10n ** BigInt(exp)) : num(n, 10n ** BigInt(-exp))
}

export const radd = (a: Num, b: Num) => num(a.p * b.q + b.p * a.q, a.q * b.q)
export const rsub = (a: Num, b: Num) => num(a.p * b.q - b.p * a.q, a.q * b.q)
export const rmul = (a: Num, b: Num) => num(a.p * b.p, a.q * b.q)
export const rdiv = (a: Num, b: Num) => num(a.p * b.q, a.q * b.p)
export const rneg = (a: Num) => num(-a.p, a.q)
export const rcmp = (a: Num, b: Num) => {
  const d = a.p * b.q - b.p * a.q
  return d < 0n ? -1 : d > 0n ? 1 : 0
}
export const isInt = (e: E): e is Num => e.k === 'n' && e.q === 1n
export const same = (a: E, b: E) => a.key === b.key
export function rpow(a: Num, n: bigint): Num {
  if (n >= 0n) return num(a.p ** n, a.q ** n)
  if (a.p === 0n) throw new MathsError('division par zéro')
  return num(a.q ** -n, a.p ** -n)
}

// ---------------------------------------------------------------- integers

/** Largest r with r**k <= n */
export function introot(n: bigint, k: bigint): bigint {
  if (n < 2n) return n
  let x = 1n << BigInt(Math.ceil(bits(n) / Number(k)))
  for (;;) {
    const y = ((k - 1n) * x + n / x ** (k - 1n)) / k
    if (y >= x) return x
    x = y
  }
}

const factorCache = new Map<string, [bigint, bigint][]>()

/** Prime factors up to 2^15; what remains is kept whole, after looking for a perfect power. */
export function factorint(n: bigint): [bigint, bigint][] {
  const id = n.toString()
  const known = factorCache.get(id)
  if (known) return known
  const out: [bigint, bigint][] = []
  let rest = n
  for (let d = 2n; d < 32768n && d * d <= rest; d += d === 2n ? 1n : 2n) {
    let count = 0n
    while (rest % d === 0n) {
      rest /= d
      count++
    }
    if (count) out.push([d, count])
  }
  if (rest > 1n) {
    let exp = 1n
    for (const k of [2n, 3n, 5n, 7n, 11n]) {
      for (let r = introot(rest, k); r > 1n && r ** k === rest; r = introot(rest, k)) {
        rest = r
        exp *= k
      }
    }
    out.push([rest, exp])
  }
  if (factorCache.size > 5000) factorCache.clear()
  factorCache.set(id, out)
  return out
}

// ---------------------------------------------------------------- building

const node = (b: E, e: Num): Pow => ({ k: 'pow', b, e, key: `(${b.key})^(${e.key})` })
const byKey = (a: E, b: E) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

/** A product kept as written: factor() gives 2(x+3), which mul() would distribute. */
export function rawMul(c: Num, factors: E[]): E {
  if (!factors.length) return c
  const one = c.p === 1n && c.q === 1n
  if (one && factors.length === 1) return factors[0]
  const a: E[] = [...(one ? [] : [c]), ...[...factors].sort(byKey)]
  return { k: 'mul', a, key: '(' + a.map((x) => x.key).join('*') + ')' }
}

export function coeffMul(e: E): [Num, E] {
  if (e.k === 'n') return [e, ONE]
  if (e.k === 'mul' && e.a[0].k === 'n') return [e.a[0], rawMul(ONE, e.a.slice(1))]
  return [ONE, e]
}

export function add(...xs: E[]): E {
  let constant = ZERO
  const terms = new Map<string, [E, Num]>()
  const todo = [...xs]
  while (todo.length) {
    const x = todo.pop()!
    if (x.k === 'n') constant = radd(constant, x)
    else if (x.k === 'add') todo.push(...x.a)
    else {
      const [c, rest] = coeffMul(x)
      const old = terms.get(rest.key)
      terms.set(rest.key, [rest, old ? radd(old[1], c) : c])
    }
  }
  const out: E[] = constant.p ? [constant] : []
  for (const [rest, c] of terms.values()) if (c.p) out.push(rawMul(c, rest.k === 'mul' ? rest.a : [rest]))
  if (out.length > 1 && out.some((t) => t.k === 'add')) return add(...out)
  if (!out.length) return ZERO
  if (out.length === 1) return out[0]
  out.sort(byKey)
  return { k: 'add', a: out, key: '(' + out.map((t) => t.key).join('+') + ')' }
}

/** integer^exponent for 0 < exponent < 1, from prime -> exponent */
function radicals(primes: Map<bigint, Num>): [Num, E[]] {
  let c = ONE
  const groups = new Map<string, [bigint, Num]>()
  for (const [p, e] of primes) {
    let whole = e.p / e.q
    if (e.p < 0n && e.p % e.q) whole -= 1n
    c = rmul(c, rpow(num(p), whole))
    const f = rsub(e, num(whole))
    if (!f.p) continue
    const id = p < 0n ? 'i' + f.key : f.key
    const old = groups.get(id)
    groups.set(id, [old ? old[0] * p : p, f])
  }
  return [c, [...groups.values()].map(([n, f]) => node(num(n), f))]
}

function addPrimes(primes: Map<bigint, Num>, n: bigint, e: Num) {
  const put = (p: bigint, x: Num) => primes.set(p, primes.has(p) ? radd(primes.get(p)!, x) : x)
  if (n < 0n) put(-1n, e)
  for (const [p, count] of factorint(big(n))) put(p, rmul(e, num(count)))
}

export function mul(...xs: E[]): E {
  if (xs.length === 2) {
    // SymPy keeps -1 * (2(x+3)) as -2(x+3)
    const [n, m] = xs[0].k === 'n' ? xs : [xs[1], xs[0]]
    if (n.k === 'n' && n.p && m.k === 'mul' && m.a.length === 2 && m.a[0].k === 'n' && m.a[1].k === 'add') {
      return rawMul(rmul(n, m.a[0]), [m.a[1]])
    }
  }
  let c = ONE
  const primes = new Map<bigint, Num>()
  const bases = new Map<string, [E, Num]>()
  const todo = [...xs]
  while (todo.length) {
    const x = todo.pop()!
    if (x.k === 'n') c = rmul(c, x)
    else if (x.k === 'mul') todo.push(...x.a)
    else if (x.k === 'pow' && x.b.k === 'n') addPrimes(primes, x.b.p, x.e)
    else {
      const [b, e] = x.k === 'pow' ? [x.b, x.e] : [x, ONE]
      const old = bases.get(b.key)
      bases.set(b.key, [b, old ? radd(old[1], e) : e])
    }
  }
  if (!c.p) return ZERO
  const [extra, roots] = radicals(primes)
  c = rmul(c, extra)
  const others: E[] = []
  const again: E[] = []
  for (const [b, e] of bases.values()) {
    if (!e.p) continue
    const r = pow(b, e)
    const clean = e.key === '1' ? b.k !== 'mul' && b.k !== 'pow' && b.k !== 'n' : r.k === 'pow' && same(r.b, b)
    ;(clean ? others : again).push(r)
  }
  if (again.length) return mul(c, ...roots, ...others, ...again)
  if (!roots.length && others.length === 1 && others[0].k === 'add' && c.key !== '1') {
    return add(...others[0].a.map((t) => mul(c, t)))
  }
  return rawMul(c, [...roots, ...others])
}

export function pow(b: E, e: Num): E {
  if (!e.p) return ONE
  if (e.key === '1') return b
  const whole = e.q === 1n
  if (b.k === 'n') {
    if (!b.p) {
      if (e.p < 0n) throw new MathsError('division par zéro')
      return ZERO
    }
    if (whole) return rpow(b, e.p)
    const primes = new Map<bigint, Num>()
    addPrimes(primes, b.p, e)
    for (const [p, count] of factorint(b.q)) {
      const x = rmul(rneg(e), num(count))
      primes.set(p, primes.has(p) ? radd(primes.get(p)!, x) : x)
    }
    const [c, roots] = radicals(primes)
    return rawMul(c, roots)
  }
  if (b.k === 'pow' && (whole || b.b.k === 'pi' || (b.b.k === 'n' && b.b.p > 0n))) return pow(b.b, rmul(b.e, e))
  if (b.k === 'mul') {
    if (whole) return mul(...b.a.map((x) => pow(x, e)))
    const out: E[] = []
    const rest: E[] = []
    for (const x of b.a) {
      if (x.k === 'n' && x.key !== '-1') {
        out.push(num(big(x.p), x.q))
        if (x.p < 0n) rest.push(MINUS)
      } else if (x.k === 'pi' || (x.k === 'pow' && ((x.b.k === 'n' && x.b.p > 0n) || x.b.k === 'pi'))) out.push(x)
      else rest.push(x)
    }
    if (out.length) {
      const tail = mul(...rest)
      return mul(...out.map((x) => pow(x, e)), tail.k === 'mul' ? node(tail, e) : pow(tail, e))
    }
  }
  return node(b, e)
}

export const neg = (e: E) => mul(MINUS, e)
export const sub = (a: E, b: E) => add(a, neg(b))
export const div = (a: E, b: E) => mul(a, pow(b, MINUS))
export const sqrt = (e: E) => pow(e, HALF)

export function children(e: E): E[] {
  return e.k === 'add' || e.k === 'mul' ? e.a : e.k === 'pow' ? [e.b, e.e] : e.k === 'fn' ? [e.x] : []
}
export function* walk(e: E): Generator<E> {
  yield e
  for (const c of children(e)) yield* walk(c)
}
export function symbols(e: E): string[] {
  const out = new Set<string>()
  for (const n of walk(e)) if (n.k === 's') out.add(n.name)
  return [...out].sort()
}
export const isNumber = (e: E) => symbols(e).length === 0
export const numbers = (e: E) => [...walk(e)].filter((n): n is Num => n.k === 'n')

// ---------------------------------------------------------------- functions

export function absolute(e: E): E {
  if (e.k === 'n') return num(big(e.p), e.q)
  if (isNumber(e)) {
    const s = sign(e)
    if (s !== null) return s < 0 ? neg(e) : e
  }
  if (e.k === 'fn' && e.f === 'abs') return e
  const [c, rest] = coeffMul(e)
  if (c.key !== '1') return mul(num(big(c.p), c.q), absolute(rest))
  const flipped = neg(e)
  const x = e.k === 'add' && flipped.key < e.key ? flipped : e
  return { k: 'fn', f: 'abs', x, key: `abs(${x.key})` }
}

/** Angle in degrees. Exact for multiples of 15 degrees, kept as cos or sin otherwise. */
export function trig(f: 'cos' | 'sin' | 'tan', degrees: E): E {
  const keep = (g: 'cos' | 'sin' | 'tan', x: E): E => ({ k: 'fn', f: g, x, key: `${g}(${x.key})` })
  if (degrees.k !== 'n') return keep(f, degrees)
  const turn = num(f === 'tan' ? 180 : 360)
  let d = degrees
  d = rsub(d, rmul(turn, num(floor(rdiv(d, turn)))))
  const at = (n: number) => rcmp(d, num(n))
  if (f === 'tan') {
    if (at(90) === 0) throw new MathsError('tangente de 90 degrés')
    if (at(90) > 0) return neg(trig('tan', rsub(num(180), d)))
    const exact: Record<string, () => E> = {
      '0': () => ZERO, '30': () => div(sqrt(num(3)), num(3)), '45': () => ONE, '60': () => sqrt(num(3)),
      '15': () => sub(num(2), sqrt(num(3))), '75': () => add(num(2), sqrt(num(3))),
    }
    return exact[d.key]?.() ?? keep('tan', d)
  }
  if (f === 'sin') {
    if (at(180) >= 0) return neg(trig('sin', rsub(d, num(180))))
    if (at(90) > 0) return trig('sin', rsub(num(180), d))
    const c = exactCos(rsub(num(90), d))
    return c ?? (at(45) > 0 ? keep('cos', rsub(num(90), d)) : keep('sin', d))
  }
  if (at(180) > 0) return trig('cos', rsub(num(360), d))
  if (at(90) > 0) return neg(trig('cos', rsub(num(180), d)))
  return exactCos(d) ?? (at(45) > 0 ? keep('sin', rsub(num(90), d)) : keep('cos', d))
}
function exactCos(d: Num): E | null {
  const quarter = (sign: E) => div(add(sqrt(num(6)), mul(sign, sqrt(num(2)))), num(4))
  const exact: Record<string, () => E> = {
    '0': () => ONE, '90': () => ZERO, '60': () => HALF, '30': () => div(sqrt(num(3)), num(2)),
    '45': () => div(sqrt(num(2)), num(2)), '15': () => mul(num(1, 4), add(sqrt(num(6)), sqrt(num(2)))), '75': () => quarter(MINUS),
  }
  return exact[d.key]?.() ?? null
}

export function floor(r: Num): bigint {
  const d = r.p / r.q
  return r.p < 0n && r.p % r.q ? d - 1n : d
}

// ---------------------------------------------------------------- numeric value

const SCALE = 500n
const UNIT = 1n << SCALE
let piCache: bigint | null = null
function piValue(): bigint {
  // Machin: 16 atan(1/5) - 4 atan(1/239)
  const atan = (n: bigint) => {
    let sum = 0n
    let term = UNIT / n
    for (let i = 1n, s = 1n; term; i += 2n, s = -s) {
      sum += (s * term) / i
      term /= n * n
    }
    return sum
  }
  return (piCache ??= 16n * atan(5n) - 4n * atan(239n))
}

/** Value times 2^500, or null when it is not a real number (or holds a letter). */
export function approx(e: E): bigint | null {
  switch (e.k) {
    case 'n': return (e.p * UNIT) / e.q
    case 's': return null
    case 'pi': return piValue()
    case 'add': {
      let sum = 0n
      for (const x of e.a) {
        const v = approx(x)
        if (v === null) return null
        sum += v
      }
      return sum
    }
    case 'mul': {
      let r = UNIT
      for (const x of e.a) {
        const v = approx(x)
        if (v === null) return null
        r = (r * v) >> SCALE
      }
      return r
    }
    case 'pow': {
      let v = approx(e.b)
      if (v === null) return null
      if (e.e.q !== 1n) {
        if (v < 0n) return null
        v = introot(v << (SCALE * (e.e.q - 1n)), e.e.q)
      }
      const n = big(e.e.p)
      let r = UNIT
      for (let i = 0n; i < n; i++) r = (r * v) >> SCALE
      if (e.e.p > 0n) return r
      return r ? (UNIT * UNIT) / r : null
    }
    case 'fn': {
      const v = approx(e.x)
      if (v === null) return null
      if (e.f === 'abs') return big(v)
      let x = ((v * piValue()) >> SCALE) / 180n
      const twoPi = 2n * piValue()
      x = ((x % twoPi) + twoPi) % twoPi
      const series = (start: bigint, from: bigint) => {
        let sum = 0n
        let term = start
        for (let i = from; term; i += 2n) {
          sum += term
          term = (-((((term * x) >> SCALE) * x) >> SCALE)) / ((i + 1n) * (i + 2n))
        }
        return sum
      }
      const cos = series(UNIT, 0n)
      const sin = series(x, 1n)
      if (e.f === 'cos') return cos
      if (e.f === 'sin') return sin
      return cos ? (sin * UNIT) / cos : null
    }
  }
}

/** -1, 0 or 1; null when not real. Zero here means "closer to zero than we can tell". */
export function sign(e: E): number | null {
  if (e.k === 'n') return e.p < 0n ? -1 : e.p > 0n ? 1 : 0
  const v = approx(e)
  if (v === null) return null
  return big(v) < 1n << 120n ? 0 : v < 0n ? -1 : 1
}

export function toNumber(e: E): number {
  const v = approx(e)
  if (v === null) return NaN
  const extra = Math.max(0, bits(v) - 60)
  return Number(v >> BigInt(extra)) * 2 ** (extra - Number(SCALE))
}
export const fromApprox = (v: bigint) => num(v, UNIT)
