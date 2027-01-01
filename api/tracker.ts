// Pure tracker rules. Days are texts such as 2027-01-31; today is always passed in.
export const INTERVALS = [1, 3, 7, 21]
const DIAGNOSTIC_MAX = 12

export type Result = 'unaided' | 'aided' | 'failed'
export type Outcome = { skill: string; day: string; result: Result }
export type Status = {
  state: 'new' | 'learning' | 'solid' | 'review-due'
  successes: number
  due: string | null
  failures: number // failed since the last unaided success
}
export type Graph = Record<string, string[]>
export type Proposal = { skill: string; title: string; mode: string; reason: string }

export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)

export function skillStatus(events: Outcome[], today: string): Status {
  const s: Status = { state: 'new', successes: 0, due: null, failures: 0 }
  let days = new Set<string>()
  let stage = 0
  for (const e of events) {
    if (s.state === 'new') s.state = 'learning'
    if (e.result === 'failed') s.failures++
    else if (e.result === 'unaided') s.failures = 0
    if (s.state === 'solid') {
      if (e.day < s.due!) continue
      if (e.result === 'unaided') {
        stage++
        s.successes++
        s.due = addDays(e.day, INTERVALS[Math.min(stage, INTERVALS.length - 1)])
      } else if (e.result === 'failed') {
        Object.assign(s, { state: 'learning', successes: 0, due: null })
        days = new Set()
        stage = 0
      }
    } else if (e.result === 'unaided') {
      s.successes++
      days.add(e.day)
      if (s.successes >= 3 && days.size >= 2) Object.assign(s, { state: 'solid', due: addDays(e.day, INTERVALS[0]) })
    }
  }
  if (s.state === 'solid' && today >= s.due!) s.state = 'review-due'
  return s
}

export const statuses = (graph: Graph, events: Outcome[], today: string): Record<string, Status> =>
  Object.fromEntries(Object.keys(graph).map((k) => [k, skillStatus(events.filter((e) => e.skill === k), today)]))

/** Drops missing skills; a missing prerequisite is replaced by its own prerequisites. */
export function restrict(graph: Graph, keep: Set<string>): Graph {
  const pre = (k: string, seen: Set<string>): string[] => (graph[k] ?? []).flatMap((p) => {
    if (seen.has(p)) return []
    seen.add(p)
    return keep.has(p) ? [p] : pre(p, seen)
  })
  return Object.fromEntries(Object.keys(graph).filter((k) => keep.has(k)).map((k) => [k, pre(k, new Set())]))
}

function ancestors(graph: Graph, k: string, seen = new Set<string>()): Set<string> {
  for (const p of graph[k] ?? []) {
    if (seen.has(p)) continue
    seen.add(p)
    ancestors(graph, p, seen)
  }
  return seen
}

/** results: skills already tested, in order, with whether he passed */
export function nextDiagnostic(graph: Graph, results: Map<string, boolean>, seeds: string[]): string | null {
  if (results.size >= DIAGNOSTIC_MAX) return null
  const known = new Set(results.keys())
  for (const [k, ok] of results) if (ok) ancestors(graph, k, known)
  for (const [k, ok] of [...results].reverse()) {
    const below = ok ? undefined : (graph[k] ?? []).find((p) => !known.has(p))
    if (below) return below
  }
  return seeds.find((s) => s in graph && !known.has(s)) ?? null
}

export const unproven = (s: Status) => s.state !== 'solid' && s.state !== 'review-due'

/** Weakest unproven prerequisite of a skill, nearest level first */
export function weakCause(graph: Graph, sts: Record<string, Status>, skill: string): string | null {
  const seen = new Set<string>()
  let level = graph[skill] ?? []
  while (level.length) {
    const weak = level.filter((p) => unproven(sts[p]))
    if (weak.length) return weak.sort((a, b) => sts[b].failures - sts[a].failures || sts[a].successes - sts[b].successes)[0]
    level.forEach((p) => seen.add(p))
    level = level.flatMap((p) => (graph[p] ?? []).filter((q) => !seen.has(q)))
  }
  return null
}

export function proposals(graph: Graph, titles: Record<string, string>, events: Outcome[], today: string): Proposal[] {
  const sts = statuses(graph, events, today)
  const all = Object.entries(sts)
  const out: Proposal[] = []
  const propose = (skill: string, mode: string, reason: string) => {
    if (out.length < 3 && !out.some((p) => p.skill === skill)) out.push({ skill, title: titles[skill], mode, reason })
  }
  for (const [k] of all.filter(([, s]) => s.failures >= 2 && unproven(s)).slice(0, 2)) {
    const cause = weakCause(graph, sts, k)
    if (cause) propose(cause, 'practice', `Deux essais ratés sur « ${titles[k]} » : renforçons d'abord cette base.`)
  }
  for (const [k] of all.filter(([, s]) => s.state === 'review-due').sort(([, a], [, b]) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : 0))) {
    if (out.length < 2) propose(k, 'review', "C'est le moment de réviser, pour ne pas oublier.")
  }
  // skills with a failure come before those that only need more practice
  const learning = all.filter(([, s]) => s.state === 'learning')
  for (const [k] of learning.filter(([, s]) => s.failures)) propose(k, 'practice', 'Une erreur ici : on la reprend ensemble.')
  for (const [k] of learning.filter(([, s]) => !s.failures)) propose(k, 'practice', "Tu as commencé : continue jusqu'à la maîtriser.")
  // next new skill: course chapters first, prerequisites not currently failing
  const fresh = all.filter(([k, s]) => s.state === 'new' && !graph[k].some((p) => sts[p].failures)).map(([k]) => k)
  const next = fresh.find((k) => k.startsWith('3AC')) ?? fresh[0]
  if (next) propose(next, 'practice', 'Une nouvelle compétence à découvrir.')
  const solid = all.find(([, s]) => s.state === 'solid')
  if (!out.length && solid) propose(solid[0], 'defi', 'Tout est à jour : un petit défi ?')
  return out
}
