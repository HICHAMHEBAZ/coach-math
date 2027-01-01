// Normal form: a fraction of polynomials whose unknowns are letters, pi, roots of primes and nested roots.
// Distinct products of prime roots are linearly independent over the rationals, so zero is decided exactly.
import {
  add, factorint, floor, HALF, introot, isNumber, MathsError, MINUS, mul, num, ONE, PI, pow, radd, rcmp, rdiv, rmul, rneg,
  rsub, sign, sym, symbols, toNumber, ZERO, type E, type Num,
} from './expr.ts'

export type Gen = { key: string; base: E; kind: 'free' | 'prime' | 'root'; value?: Poly }
export type Mono = { g: Gen; e: Num }[]
export type Poly = Map<string, { m: Mono; c: Num }>
export type Frac = [Poly, Poly]

const monoKey = (m: Mono) => m.map((x) => `${x.g.key}^${x.e.key}`).join(' ')
export const constant = (c: Num): Poly => (c.p ? new Map([['', { m: [], c }]]) : new Map())
const single = (g: Gen, e: Num): Poly => {
  const m = [{ g, e }]
  return new Map([[monoKey(m), { m, c: ONE }]])
}

function put(out: Poly, m: Mono, c: Num) {
  const key = monoKey(m)
  const old = out.get(key)
  const sum = old ? radd(old.c, c) : c
  if (sum.p) out.set(key, { m, c: sum })
  else out.delete(key)
}

export function padd(a: Poly, b: Poly, k: Num = ONE): Poly {
  const out: Poly = new Map(a)
  for (const t of b.values()) put(out, t.m, rmul(t.c, k))
  return out
}
export const pscale = (a: Poly, k: Num): Poly => padd(new Map(), a, k)

export function pmul(a: Poly, b: Poly): Poly {
  let out: Poly = new Map()
  for (const x of a.values()) {
    for (const y of b.values()) {
      let c = rmul(x.c, y.c)
      const exps = new Map<string, { g: Gen; e: Num }>()
      for (const t of [...x.m, ...y.m]) {
        const old = exps.get(t.g.key)
        exps.set(t.g.key, { g: t.g, e: old ? radd(old.e, t.e) : t.e })
      }
      const m: Mono = []
      let extra: Poly | null = null
      for (const t of exps.values()) {
        let e = t.e
        if (t.g.kind === 'prime') {
          const whole = floor(e)
          const p = (t.g.base as Num).p
          c = rmul(c, whole >= 0n ? num(p ** whole) : num(1n, p ** -whole))
          e = rsub(e, num(whole))
        } else if (t.g.kind === 'root' && t.g.value) {
          for (; rcmp(e, ONE) >= 0; e = rsub(e, ONE)) extra = extra ? pmul(extra, t.g.value) : t.g.value
        }
        if (e.p) m.push({ g: t.g, e })
      }
      m.sort((p, q) => (p.g.key < q.g.key ? -1 : 1))
      if (!extra) put(out, m, c)
      else out = padd(out, pmul(new Map([[monoKey(m), { m, c }]]), extra))
    }
  }
  return out
}

export function ppow(a: Poly, n: number): Poly {
  let out = constant(ONE)
  for (let i = 0; i < n; i++) out = pmul(out, a)
  return out
}

const polyKey = (p: Poly) => [...p].map(([k, t]) => `${t.c.key}*${k}`).sort().join('+')
export const asConstant = (p: Poly): Num | null => (p.size === 0 ? ZERO : p.size === 1 && p.has('') ? p.get('')!.c : null)

function rationalSqrt(r: Num): Num | null {
  if (r.p < 0n) return null
  const a = introot(r.p, 2n)
  const b = introot(r.q, 2n)
  return a * a === r.p && b * b === r.q ? num(a, b) : null
}

/** sqrt(a + b*sqrt(c)) as a sum of two roots, when that exists */
function denest(p: Poly): E | null {
  const a = p.get('')?.c ?? ZERO
  const rest = [...p.values()].filter((t) => t.m.length)
  if (rest.length !== 1 || rest[0].m.some((x) => x.g.kind !== 'prime' || x.e.key !== '1/2')) return null
  const c = rest[0].m.reduce((n, x) => rmul(n, x.g.base as Num), ONE)
  const s = rationalSqrt(rsub(rmul(a, a), rmul(rmul(rest[0].c, rest[0].c), c)))
  if (!s || rcmp(a, s) < 0) return null
  const half = (x: Num) => pow(rmul(x, HALF), HALF)
  return add(half(radd(a, s)), mul(num(rest[0].c.p < 0n ? -1 : 1), half(rsub(a, s))))
}

function rootOf(b: E, e: Num): Frac {
  const whole = floor(e)
  const f = rsub(e, num(whole))
  const [n, d] = toFrac(b)
  let value: Poly | undefined
  let bottom: Poly = constant(ONE)
  let base = b
  const dc = asConstant(d)
  if (dc) {
    value = pscale(n, rdiv(ONE, dc))
    base = fromPoly(value)
    if (base.k !== 'add') {
      const r = pow(base, f)
      if (r.k !== 'pow' || r.b.k === 'add') return times(toFrac(r), power([n, d], whole))
      if (r.b.k === 's' || r.b.k === 'pi') return times([single(free(r.b), r.e), constant(ONE)], power([n, d], whole))
    }
    if (f.key === '1/2') {
      const sum = denest(value)
      if (sum) return times(toFrac(sum), power([n, d], whole))
    }
  } else if (isNumber(b) && sign(fromPoly(d)) === 1) {
    // root of a fraction of positive numbers: make the denominator whole
    const q = Number(f.q)
    value = pmul(n, ppow(d, q - 1))
    base = fromPoly(value)
    if (f.p === 1n) {
      bottom = d
      return times(times(rootOf(base, f), [constant(ONE), bottom]), power([n, d], whole))
    }
    value = undefined
    base = b
  }
  const g: Gen = { key: 'r:' + (value ? polyKey(value) : base.key), base, kind: 'root', value }
  return times([single(g, f), constant(ONE)], power([n, d], whole))
}

const free = (e: E): Gen => ({ key: 's:' + e.key, base: e, kind: 'free' })
const times = (a: Frac, b: Frac): Frac => [pmul(a[0], b[0]), pmul(a[1], b[1])]
function power([n, d]: Frac, k: bigint): Frac {
  const times = Number(k < 0n ? -k : k)
  if (k < 0n && !n.size) throw new MathsError('division par zéro')
  return k < 0n ? [ppow(d, times), ppow(n, times)] : [ppow(n, times), ppow(d, times)]
}

export function toFrac(e: E): Frac {
  const one = constant(ONE)
  switch (e.k) {
    case 'n': return [constant(e), one]
    case 's': case 'pi': case 'fn': return [single(free(e), ONE), one]
    case 'mul': return e.a.map(toFrac).reduce(times)
    case 'add': {
      const groups = new Map<string, Frac>()
      for (const x of e.a) {
        const [n, d] = toFrac(x)
        const c = asConstant(d)
        const [top, bottom] = c ? [pscale(n, rdiv(ONE, c)), one] : [n, d]
        const key = polyKey(bottom)
        const old = groups.get(key)
        groups.set(key, [old ? padd(old[0], top) : top, bottom])
      }
      return [...groups.values()].reduce(([a, b], [c, d]) => [padd(pmul(a, d), pmul(c, b)), pmul(b, d)])
    }
    case 'pow': {
      if (e.e.q === 1n) return power(toFrac(e.b), e.e.p)
      if (e.b.k === 'n') {
        let out = one
        const roots: [bigint, bigint][] = e.b.p < 0n ? [[-1n, 1n]] : []
        roots.push(...factorint(e.b.p < 0n ? -e.b.p : e.b.p))
        for (const [p, k] of roots) {
          out = pmul(out, single({ key: 'p:' + p, base: num(p), kind: 'prime' }, rmul(e.e, num(k))))
        }
        return [pmul(out, one), one]
      }
      return rootOf(e.b, e.e)
    }
  }
}

export function fromPoly(p: Poly): E {
  return add(...[...p.values()].map((t) => mul(t.c, ...t.m.map((x) => pow(x.g.base, x.e)))))
}

export const isZero = (e: E) => e.k === 'n' ? !e.p : toFrac(e)[0].size === 0

/** Terms that expand() would write, counted up to a cap. */
export function countTerms(e: E, cap: number): number {
  if (e.k === 'add') return e.a.reduce((n, x) => n + countTerms(x, cap), 0)
  if (e.k === 'mul') return e.a.reduce((n, x) => Math.min(n * countTerms(x, cap), cap + 1), 1)
  if (e.k === 'pow') {
    const k = countTerms(e.b, cap)
    const n = Number((e.e.p < 0n ? -e.e.p : e.e.p) / e.e.q)
    if (k <= 1 || n <= 1) return k
    let c = 1
    for (let i = 1; i < k && c <= cap; i++) c = (c * (n + i)) / i
    return Math.min(Math.round(c), cap + 1)
  }
  return e.k === 'fn' ? countTerms(e.x, cap) : 1
}

export function expand(e: E): E {
  if (e.k === 'n' || e.k === 's') return e
  const [n, d] = toFrac(e)
  const c = asConstant(d)
  if (c) return fromPoly(pscale(n, rdiv(ONE, c)))
  if (d.size === 1) {
    const [t] = d.values()
    const inverse = mul(rdiv(ONE, t.c), ...t.m.map((x) => pow(x.g.base, rneg(x.e))))
    return add(...[...n.values()].map((x) => mul(x.c, ...x.m.map((y) => pow(y.g.base, y.e)), inverse)))
  }
  const bottom = pow(fromPoly(d), MINUS)
  return add(...[...n.values()].map((x) => mul(x.c, ...x.m.map((y) => pow(y.g.base, y.e)), bottom)))
}

/** Removes the square roots from a denominator by multiplying by the conjugate. */
export function rationalize([n, d]: Frac): Frac {
  for (let turn = 0; turn < 12; turn++) {
    const c = asConstant(d)
    if (c) return [pscale(n, rdiv(ONE, c)), constant(ONE)]
    const root = [...d.values()].flatMap((t) => t.m).find((x) => x.g.kind !== 'free' && x.e.q !== 1n)
    if (!root) break
    let by: Poly
    if (d.size === 1) by = single(root.g, rsub(ONE, root.e))
    else {
      if (root.e.key !== '1/2') break
      by = new Map()
      for (const t of d.values()) put(by, t.m, t.m.some((x) => x.g.key === root.g.key) ? rneg(t.c) : t.c)
    }
    n = pmul(n, by)
    d = pmul(d, by)
  }
  return [n, d]
}

// ---------------------------------------------------------------- factoring over the rationals

type ZPoly = bigint[] // coefficients of 1, t, t^2...
const zgcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a
  b = b < 0n ? -b : b
  while (b) [a, b] = [b, a % b]
  return a
}
const trim = (a: ZPoly) => {
  while (a.length && !a[a.length - 1]) a.pop()
  return a
}
const mod = (a: bigint, p: bigint) => ((a % p) + p) % p
function powmod(b: bigint, e: bigint, p: bigint) {
  let r = 1n
  for (b = mod(b, p); e; e >>= 1n, b = (b * b) % p) if (e & 1n) r = (r * b) % p
  return r
}
const mreduce = (a: ZPoly, p: bigint) => trim(a.map((x) => mod(x, p)))
function mmul(a: ZPoly, b: ZPoly, p: bigint): ZPoly {
  if (!a.length || !b.length) return []
  const out = new Array<bigint>(a.length + b.length - 1).fill(0n)
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j] += x * y)))
  return mreduce(out, p)
}
function mdivmod(a: ZPoly, b: ZPoly, p: bigint): [ZPoly, ZPoly] {
  const r = [...a]
  const q = new Array<bigint>(Math.max(0, a.length - b.length + 1)).fill(0n)
  const inv = powmod(b[b.length - 1], p - 2n, p)
  for (let i = r.length - b.length; i >= 0; i--) {
    const c = mod(r[i + b.length - 1] * inv, p)
    q[i] = c
    if (c) b.forEach((x, j) => (r[i + j] = mod(r[i + j] - c * x, p)))
  }
  return [trim(q), trim(r)]
}
const monic = (a: ZPoly, p: bigint) => {
  const inv = powmod(a[a.length - 1], p - 2n, p)
  return a.map((x) => (x * inv) % p)
}
function mgcd(a: ZPoly, b: ZPoly, p: bigint): ZPoly {
  while (b.length) [a, b] = [b, mdivmod(a, b, p)[1]]
  return a.length ? monic(a, p) : a
}
function mpow(b: ZPoly, e: bigint, f: ZPoly, p: bigint): ZPoly {
  let r: ZPoly = [1n]
  for (b = mdivmod(b, f, p)[1]; e; e >>= 1n, b = mdivmod(mmul(b, b, p), f, p)[1]) {
    if (e & 1n) r = mdivmod(mmul(r, b, p), f, p)[1]
  }
  return r
}
function isPrime(n: bigint) {
  for (const p of [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]) {
    if (n === p) return true
    if (n % p === 0n) return false
  }
  let d = n - 1n
  let s = 0
  while (!(d & 1n)) {
    d >>= 1n
    s++
  }
  return [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n].every((a) => {
    let x = powmod(a, d, n)
    if (x === 1n || x === n - 1n) return true
    for (let i = 1; i < s; i++) {
      x = (x * x) % n
      if (x === n - 1n) return true
    }
    return false
  })
}
const primitive = (a: ZPoly): ZPoly => {
  const g = a.reduce(zgcd, 0n)
  const s = a[a.length - 1] < 0n ? -g : g
  return a.map((x) => x / s)
}
/** Exact quotient, or null */
function zdiv(a: ZPoly, b: ZPoly): ZPoly | null {
  const r = [...a]
  const q = new Array<bigint>(Math.max(0, a.length - b.length + 1)).fill(0n)
  const lead = b[b.length - 1]
  for (let i = r.length - b.length; i >= 0; i--) {
    const top = r[i + b.length - 1]
    if (top % lead) return null
    const c = top / lead
    q[i] = c
    if (c) b.forEach((x, j) => (r[i + j] -= c * x))
  }
  return r.some((x) => x) ? null : q
}
function zpgcd(a: ZPoly, b: ZPoly): ZPoly {
  while (b.length) {
    const r = [...a]
    while (r.length >= b.length) {
      const c = r[r.length - 1]
      const lead = b[b.length - 1]
      const shift = r.length - b.length
      for (let i = 0; i < r.length; i++) r[i] *= lead
      b.forEach((x, j) => (r[shift + j] -= c * x))
      trim(r)
    }
    ;[a, b] = [b, r.length ? primitive(r) : r]
  }
  return primitive(a)
}

function* subsets(n: number, size: number, from = 0): Generator<number[]> {
  if (!size) yield []
  else for (let i = from; i <= n - size; i++) for (const rest of subsets(n, size - 1, i + 1)) yield [i, ...rest]
}

/** Irreducible factors of a primitive polynomial without repeated factors */
function squareFreeFactors(f: ZPoly): ZPoly[] {
  const n = f.length - 1
  if (n <= 1) return [f]
  const lead = f[n]
  const size = f.reduce((s, x) => s + (x < 0n ? -x : x), 0n)
  const derivative = f.slice(1).map((x, i) => x * BigInt(i + 1))
  let p = (2n * lead * size) << BigInt(n + 1)
  p |= 1n
  for (;; p += 2n) if (isPrime(p) && lead % p && mgcd(mreduce(f, p), mreduce(derivative, p), p).length === 1) break
  // distinct degrees, then equal degrees
  const local: ZPoly[] = []
  let rest = monic(mreduce(f, p), p)
  let x: ZPoly = [0n, 1n]
  let seed = 1n
  const split = (g: ZPoly, d: number): ZPoly[] => {
    if (g.length - 1 === d) return [g]
    for (;;) {
      const r: ZPoly = trim(Array.from({ length: g.length - 1 }, () => (seed = (seed * 6364136223846793005n + 1442695040888963407n) % p)))
      if (r.length < 2) continue
      const h = mpow(r, (p ** BigInt(d) - 1n) / 2n, g, p)
      const c = mgcd(g, mreduce([(h[0] ?? 0n) - 1n, ...h.slice(1)], p), p)
      if (c.length > 1 && c.length < g.length) return [...split(c, d), ...split(mdivmod(g, c, p)[0], d)]
    }
  }
  for (let d = 1; rest.length - 1 >= 2 * d; d++) {
    x = mpow(x, p, rest, p)
    const minus = [...x]
    while (minus.length < 2) minus.push(0n)
    minus[1] -= 1n
    const g = mgcd(rest, mreduce(minus, p), p)
    if (g.length > 1) {
      local.push(...split(g, d))
      rest = mdivmod(rest, g, p)[0]
      x = rest.length > 1 ? mdivmod(x, rest, p)[1] : []
    }
  }
  if (rest.length > 1) local.push(rest)
  // put the modular factors back together
  const out: ZPoly[] = []
  let left = f
  let pool = local
  let tries = 0
  for (let k = 1; 2 * k <= pool.length; ) {
    let found = false
    for (const pick of subsets(pool.length, k)) {
      if (++tries > 20000) throw new MathsError('factorisation trop grande')
      let g: ZPoly = [left[left.length - 1]]
      for (const i of pick) g = mmul(g, pool[i], p)
      const c = primitive(g.map((v) => (v > p / 2n ? v - p : v)))
      const q = zdiv(left, c)
      if (q) {
        out.push(c)
        left = primitive(q)
        pool = pool.filter((_, i) => !pick.includes(i))
        found = true
        break
      }
    }
    if (!found) k++
  }
  if (left.length > 1) out.push(left)
  return out
}

function factorZ(f: ZPoly): [ZPoly, number][] {
  const out: [ZPoly, number][] = []
  const d = f.slice(1).map((x, i) => x * BigInt(i + 1))
  let c = zpgcd(f, d)
  let w = zdiv(f, c)!
  for (let i = 1; w.length > 1; i++) {
    const y = c.length > 1 ? zpgcd(w, c) : [1n]
    const z = primitive(zdiv(w, y)!)
    if (z.length > 1) for (const g of squareFreeFactors(z)) out.push([g, i])
    w = y
    c = primitive(zdiv(c, y) ?? c)
  }
  return out
}

/** content * product of factors^n. Letters only; other roots are left inside. */
export function factorPoly(p: Poly): { c: Num; factors: [Poly, Num][] } {
  const gens = new Map<string, Gen>()
  for (const t of p.values()) for (const x of t.m) gens.set(x.g.key, x.g)
  const names = [...gens.keys()].sort()
  // common powers
  const factors: [Poly, Num][] = []
  let rest: Poly = p
  for (const name of names) {
    const low = [...p.values()].map((t) => t.m.find((x) => x.g.key === name)?.e ?? ZERO).reduce((a, b) => (rcmp(a, b) < 0 ? a : b))
    if (!low.p) continue
    factors.push([single(gens.get(name)!, ONE), low])
    const next: Poly = new Map()
    for (const t of rest.values()) {
      put(next, t.m.map((x) => (x.g.key === name ? { g: x.g, e: rsub(x.e, low) } : x)).filter((x) => x.e.p), t.c)
    }
    rest = next
  }
  // content, with a positive leading coefficient (first letter, highest power)
  const list = [...rest.values()]
  const q = list.reduce((l, t) => (l * t.c.q) / zgcd(l, t.c.q), 1n)
  const g = list.reduce((d, t) => zgcd(d, (t.c.p * q) / t.c.q), 0n)
  const used = names.filter((n) => list.some((t) => t.m.some((x) => x.g.key === n)))
  const exp = (t: { m: Mono }, n: string) => t.m.find((x) => x.g.key === n)?.e ?? ZERO
  const lead = list.reduce((a, b) => {
    for (const n of used) {
      const c = rcmp(exp(a, n), exp(b, n))
      if (c) return c > 0 ? a : b
    }
    return a
  })
  const c = num(lead.c.p < 0n ? -g : g, q)
  rest = pscale(rest, rdiv(ONE, c))
  if (asConstant(rest)) return { c, factors }
  const plain = used.every((n) => gens.get(n)!.kind === 'free') && [...rest.values()].every((t) => t.m.every((x) => x.e.q === 1n && x.e.p > 0n))
  if (!plain) return { c, factors: [...factors, [rest, ONE]] }
  // one letter t: each letter becomes t^(D^i)
  const top = Math.max(...[...rest.values()].flatMap((t) => t.m.map((x) => Number(x.e.p)))) + 1
  const weight = new Map(used.map((n, i) => [n, top ** (used.length - 1 - i)]))
  const flat: ZPoly = []
  for (const t of rest.values()) {
    const at = t.m.reduce((s, x) => s + Number(x.e.p) * weight.get(x.g.key)!, 0)
    if (at > 120) throw new MathsError('factorisation trop grande')
    while (flat.length <= at) flat.push(0n)
    flat[at] = t.c.p
  }
  const back = (f: ZPoly): Poly => {
    const out: Poly = new Map()
    f.forEach((v, at) => {
      if (!v) return
      const m: Mono = []
      for (const n of used) {
        const e = Math.floor(at / weight.get(n)!)
        at -= e * weight.get(n)!
        if (e) m.push({ g: gens.get(n)!, e: num(e) })
      }
      put(out, m, num(v))
    })
    return out
  }
  const merge = (f: Poly) => {
    const old = factors.find(([x]) => polyKey(x) === polyKey(f))
    if (old) old[1] = radd(old[1], ONE)
    else factors.push([f, ONE])
  }
  let pool = factorZ(primitive(flat)).flatMap(([f, k]) => Array.from({ length: k }, () => f))
  if (used.length === 1) {
    pool.forEach((f) => merge(back(f)))
    return { c, factors }
  }
  let left = primitive(flat)
  let tries = 0
  for (let k = 1; 2 * k <= pool.length; ) {
    let found = false
    for (const pick of subsets(pool.length, k)) {
      if (++tries > 5000) throw new MathsError('factorisation trop grande')
      const f = pick.map((i) => pool[i]).reduce(zmul)
      const other = zdiv(left, f)!
      if (polyKey(pmul(back(f), back(other))) !== polyKey(back(left))) continue
      merge(back(f))
      left = other
      pool = pool.filter((_, i) => !pick.includes(i))
      found = true
      break
    }
    if (!found) k++
  }
  if (left.length > 1) merge(back(left))
  return { c, factors }
}
function zmul(a: ZPoly, b: ZPoly): ZPoly {
  const out = new Array<bigint>(a.length + b.length - 1).fill(0n)
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j] += x * y)))
  return out
}

/** Numerator and denominator without common factor */
export function cancelFrac(f: Frac): Frac {
  const [n, d] = rationalize(f)
  if (asConstant(d) || !n.size) return [n, constant(ONE)]
  const a = factorPoly(n)
  const b = factorPoly(d)
  for (const x of a.factors) {
    const y = b.factors.find(([g]) => polyKey(g) === polyKey(x[0]))
    if (!y) continue
    const common = rcmp(x[1], y[1]) < 0 ? x[1] : y[1]
    x[1] = rsub(x[1], common)
    y[1] = rsub(y[1], common)
  }
  const k = rdiv(a.c, b.c)
  const join = (c: Num, list: [Poly, Num][]) => list.reduce((out, [g, e]) => {
    if (e.q === 1n) return pmul(out, ppow(g, Number(e.p)))
    const [t] = g.values()
    return pmul(out, single(t.m[0].g, e))
  }, constant(c))
  return [join(num(k.p), a.factors), join(num(k.q), b.factors)]
}

export { sym, symbols, PI, toNumber }
