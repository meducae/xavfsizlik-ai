/** Small seeded PRNG (mulberry32) with Poisson sampling. Deterministic across runs. */
export class SimRng {
  private a: number
  constructor(seed: number) {
    this.a = seed >>> 0 || 1
  }
  next() {
    this.a = (this.a + 0x6d2b79f5) >>> 0
    let t = this.a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next()
  }
  /** Approximately normal(0,1) via sum of uniforms (cheap, bounded tails). */
  normalish() {
    return (this.next() + this.next() + this.next() + this.next() - 2) * 1.732
  }
  poisson(lambda: number) {
    if (lambda <= 0) return 0
    if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * this.normalish()))
    const L = Math.exp(-lambda)
    let k = 0
    let p = 1
    do {
      k++
      p *= this.next()
    } while (p > L)
    return k - 1
  }
}

/** Stateless uniform in [0,1) from (seed, id, salt): same person ⇒ same draw in every scenario. */
export function hashU(seed: number, id: number, salt: number) {
  let h = (seed ^ Math.imul(id, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
