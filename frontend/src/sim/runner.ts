/**
 * Client for the headless comparison worker. A new request supersedes any
 * running one (the old worker is terminated). Falls back to a chunked
 * main-thread run when Web Workers are unavailable.
 */
import { CrowdSim } from './engine'
import type { DetailedMetrics, TimeSeries, TwinConfig } from './types'

export interface RunOutcome {
  metrics: DetailedMetrics
  series: TimeSeries
}

export interface ComparisonRequest {
  id: number
  configA: TwinConfig
  configB: TwinConfig
  seed: number
}

export type WorkerMessage =
  | { type: 'progress'; id: number; fraction: number }
  | { type: 'done'; id: number; a: RunOutcome; b: RunOutcome; computeMs: number }

export interface ComparisonResult {
  a: RunOutcome
  b: RunOutcome
  computeMs: number
}

let worker: Worker | null = null
let seq = 0

export function runComparison(configA: TwinConfig, configB: TwinConfig, seed: number, onProgress: (f: number) => void): { promise: Promise<ComparisonResult>; cancel: () => void } {
  const id = ++seq
  let cancelled = false
  if (typeof Worker === 'undefined') {
    const promise = (async () => {
      const t0 = performance.now()
      const runOne = async (c: TwinConfig, base: number) => {
        const sim = new CrowdSim(c, seed)
        while (!sim.finished) {
          for (let k = 0; k < 200 && !sim.finished; k++) sim.step()
          onProgress(base + 0.5 * Math.min(1, sim.t / c.maxS))
          await new Promise((r) => setTimeout(r, 0))
          if (cancelled) throw new Error('cancelled')
        }
        return { metrics: sim.metrics(), series: sim.series }
      }
      const a = await runOne(configA, 0)
      const b = await runOne(configB, 0.5)
      return { a, b, computeMs: performance.now() - t0 }
    })()
    return { promise, cancel: () => (cancelled = true) }
  }
  worker?.terminate()
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  worker = w
  const promise = new Promise<ComparisonResult>((resolve, reject) => {
    w.onmessage = (e: MessageEvent<WorkerMessage>) => {
      const m = e.data
      if (m.id !== id) return
      if (m.type === 'progress') onProgress(m.fraction)
      else {
        resolve({ a: m.a, b: m.b, computeMs: m.computeMs })
        w.terminate()
        if (worker === w) worker = null
      }
    }
    w.onerror = (err) => reject(err)
    const req: ComparisonRequest = { id, configA, configB, seed }
    w.postMessage(req)
  })
  return {
    promise,
    cancel: () => {
      cancelled = true
      w.terminate()
      if (worker === w) worker = null
    },
  }
}
