/**
 * Live runtime: two CrowdSim instances (A and B) stepped in lockstep with the
 * same seed, plus the shared camera state used to synchronise split views.
 * Rendering reads positions directly from the sims (no React state per frame).
 */
import { CrowdSim, DT } from '@/sim/engine'
import type { TwinConfig } from '@/sim/types'
import { useTwin } from './store'

export const runtime = {
  simA: null as CrowdSim | null,
  simB: null as CrowdSim | null,
  /** interpolation factor between the previous and current physics step */
  alpha: 0,
  acc: 0,
  frameMs: 16.7,
  stepMs: 0,
}

export function rebuildLive(a: TwinConfig, b: TwinConfig, seed: number) {
  runtime.simA = new CrowdSim(a, seed)
  runtime.simB = new CrowdSim(b, seed)
  runtime.acc = 0
  runtime.alpha = 0
}

/** Shared camera pose for synchronised split views. */
export const camSync = {
  version: 0,
  source: '',
  pos: [0, 0, 0] as [number, number, number],
  target: [0, 0, 0] as [number, number, number],
  zoom: 1,
}

let raf = 0
let last = 0
let lastTick = 0
let users = 0

function frame(now: number) {
  raf = requestAnimationFrame(frame)
  const dtReal = Math.min(0.1, (now - last) / 1000)
  runtime.frameMs = runtime.frameMs * 0.9 + (now - last) * 0.1
  last = now
  const s = useTwin.getState()
  const a = runtime.simA
  const b = runtime.simB
  if (!a || !b) return
  if (s.running && !(a.finished && b.finished)) {
    runtime.acc += dtReal * s.speed
    let steps = 0
    const t0 = performance.now()
    while (runtime.acc >= DT && steps < 12) {
      a.step()
      b.step()
      runtime.acc -= DT
      steps++
    }
    if (steps) runtime.stepMs = runtime.stepMs * 0.8 + ((performance.now() - t0) / steps) * 0.2
    if (steps === 12) runtime.acc = Math.min(runtime.acc, DT)
    runtime.alpha = Math.min(1, runtime.acc / DT)
    if (a.finished && b.finished) {
      runtime.alpha = 1
      useTwin.setState({ running: false })
    }
  }
  if (now - lastTick > 250) {
    lastTick = now
    useTwin.setState({ tick: s.tick + 1 })
  }
}

/** Start the shared animation loop (ref-counted). Returns a stop function. */
export function startLoop() {
  users++
  if (users === 1) {
    last = performance.now()
    raf = requestAnimationFrame(frame)
  }
  return () => {
    users--
    if (users === 0) cancelAnimationFrame(raf)
  }
}
