/** Random choices; the same seed gives the same choices. */
export class Rng {
  state: number
  constructor(seed: number | string = Math.floor(Math.random() * 2 ** 32)) {
    this.state = typeof seed === 'number' ? seed : [...seed].reduce((h, c) => Math.imul(h ^ c.codePointAt(0)!, 16777619), 2166136261)
  }
  random(): number {
    this.state = (this.state + 0x6d2b79f5) | 0
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
  int(low: number, high: number): number {
    return low + Math.floor(this.random() * (high - low + 1))
  }
  choice<T>(list: readonly T[]): T {
    return list[this.int(0, list.length - 1)]
  }
  shuffle<T>(list: T[]): T[] {
    for (let i = list.length - 1; i > 0; i--) {
      const j = this.int(0, i)
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }
}
