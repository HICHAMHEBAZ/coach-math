import { latexToPlain } from '../lib/latex'
import type { Figure as FigureData, Point } from '../types'
import './Figure.css'

const W = 320
const PAD = 30

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]]
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1]]
const mul = (a: Point, k: number): Point => [a[0] * k, a[1] * k]
const len = (a: Point) => Math.hypot(a[0], a[1])
const unit = (a: Point): Point => (len(a) ? mul(a, 1 / len(a)) : [0, -1])

export function Figure({ figure }: { figure: FigureData }) {
  const raw = figure.points
  const names = Object.keys(raw)
  const xs = names.map((n) => raw[n][0])
  const ys = names.map((n) => raw[n][1])
  for (const c of figure.circles ?? []) {
    const o = raw[c.center]
    const t = raw[c.through]
    if (!o || !t) continue
    const r = len(sub(t, o))
    xs.push(o[0] - r, o[0] + r)
    ys.push(o[1] - r, o[1] + r)
  }
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const spanX = Math.max(...xs) - minX || 1
  const spanY = Math.max(...ys) - minY || 1
  const scale = Math.min((W - 2 * PAD) / spanX, 220 / spanY)
  const width = spanX * scale + 2 * PAD
  const height = spanY * scale + 2 * PAD
  // y is up in the data and down in SVG.
  const p = (name: string): Point | undefined =>
    raw[name] && [PAD + (raw[name][0] - minX) * scale, height - PAD - (raw[name][1] - minY) * scale]
  const all = names.map((n) => p(n)!)
  const centre = mul(all.reduce(add, [0, 0]), 1 / Math.max(all.length, 1))
  const hidden = new Set(figure.hidden_labels ?? [])

  return (
    <svg className="figure" viewBox={`0 0 ${width} ${height}`} style={{ maxWidth: Math.max(width, 240) }} role="img" aria-label={figure.alt}>
      <title>{figure.alt}</title>
      {(figure.circles ?? []).map((c, i) => {
        const o = p(c.center)
        const t = p(c.through)
        return o && t && <circle key={`c${i}`} cx={o[0]} cy={o[1]} r={len(sub(t, o))} className="figure-line" />
      })}
      {(figure.segments ?? []).map((s, i) => {
        const a = p(s.from)
        const b = p(s.to)
        if (!a || !b) return null
        const mid = mul(add(a, b), 0.5)
        const d = unit(sub(b, a))
        let n: Point = [-d[1], d[0]]
        const out = sub(mid, centre)
        if (n[0] * out[0] + n[1] * out[1] < 0) n = mul(n, -1)
        const at = add(mid, mul(n, 12))
        return (
          <g key={`s${i}`}>
            <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="figure-line" strokeDasharray={s.style === 'dashed' ? '6 5' : undefined} />
            {s.label && (
              <text x={at[0]} y={at[1]} className="figure-label">{latexToPlain(s.label)}</text>
            )}
          </g>
        )
      })}
      {(figure.right_angles ?? []).map(([a, v, b], i) => {
        const V = p(v)
        const A = p(a)
        const B = p(b)
        if (!V || !A || !B) return null
        const u = mul(unit(sub(A, V)), 12)
        const w = mul(unit(sub(B, V)), 12)
        const pts = [add(V, u), add(add(V, u), w), add(V, w)]
        return <polyline key={`r${i}`} points={pts.map((q) => q.join(',')).join(' ')} className="figure-mark" />
      })}
      {(figure.angles ?? []).map((angle, i) => {
        const [A, V, B] = angle.at.map(p)
        if (!A || !V || !B) return null
        const u = unit(sub(A, V))
        const w = unit(sub(B, V))
        const start = add(V, mul(u, 22))
        const end = add(V, mul(w, 22))
        const sweep = u[0] * w[1] - u[1] * w[0] > 0 ? 1 : 0
        const at = add(V, mul(unit(add(u, w)), 38))
        return (
          <g key={`a${i}`}>
            <path d={`M ${start.join(' ')} A 22 22 0 0 ${sweep} ${end.join(' ')}`} className="figure-mark" />
            {angle.label && <text x={at[0]} y={at[1]} className="figure-label">{latexToPlain(angle.label)}</text>}
          </g>
        )
      })}
      {names.map((name) => {
        if (hidden.has(name)) return null
        const q = p(name)!
        const at = add(q, mul(unit(sub(q, centre)), 16))
        return (
          <g key={name}>
            <circle cx={q[0]} cy={q[1]} r="2.5" className="figure-dot" />
            <text x={at[0]} y={at[1]} className="figure-name">{name}</text>
          </g>
        )
      })}
    </svg>
  )
}
