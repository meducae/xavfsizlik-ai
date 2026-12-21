/// <reference lib="webworker" />
/**
 * Headless fast-forward: runs Scenario A and Scenario B to completion with
 * the same seed and posts metrics + time series back.
 */
import { CrowdSim } from './engine'
import type { ComparisonRequest, WorkerMessage } from './runner'

const ctx = self as unknown as DedicatedWorkerGlobalScope

ctx.onmessage = (e: MessageEvent<ComparisonRequest>) => {
  const { id, configA, configB, seed } = e.data
  const post = (m: WorkerMessage) => ctx.postMessage(m)
  const t0 = performance.now()
  const a = new CrowdSim(configA, seed)
  const ma = a.runToEnd((f) => post({ type: 'progress', id, fraction: f * 0.5 }))
  const b = new CrowdSim(configB, seed)
  const mb = b.runToEnd((f) => post({ type: 'progress', id, fraction: 0.5 + f * 0.5 }))
  post({
    type: 'done',
    id,
    a: { metrics: ma, series: a.series },
    b: { metrics: mb, series: b.series },
    computeMs: performance.now() - t0,
  })
}
