/**
 * Digital Twin UI state. Scenario A = `config`; Scenario B = the selected
 * approved intervention applied to it. Live simulations live in `runtime.ts`.
 */
import { create } from 'zustand'
import { DEFAULT_CONFIG, cloneConfig } from '@/sim/venue'
import { interventionById, type InterventionId } from '@/sim/interventions'
import type { ComparisonResult } from '@/sim/runner'
import type { TwinConfig } from '@/sim/types'

export type TwinView = 'A' | 'split' | 'B'
export type CameraMode = 'persp' | 'plan'
export const TWIN_SPEEDS = [1, 2, 4, 8] as const
export type TwinSpeed = (typeof TWIN_SPEEDS)[number]

interface TwinState {
  config: TwinConfig
  interventionId: InterventionId
  seed: number
  view: TwinView
  camera: CameraMode
  speed: TwinSpeed
  running: boolean
  densityLayer: boolean
  result: ComparisonResult | null
  /** 0..1 while the headless comparison runs, null when idle */
  progress: number | null
  savedAt: number | null
  liveSource: { zoneName: string; qIn: number } | null
  /** bumps ~4×/s so counters re-render */
  tick: number
  setConfig: (fn: (c: TwinConfig) => void) => void
  setIntervention: (id: InterventionId) => void
  setSeed: (s: number) => void
  setView: (v: TwinView) => void
  setCamera: (c: CameraMode) => void
  setSpeed: (s: TwinSpeed) => void
  setRunning: (r: boolean) => void
  setDensityLayer: (v: boolean) => void
  setLiveSource: (s: TwinState['liveSource']) => void
}

export const useTwin = create<TwinState>()((set, get) => ({
  config: cloneConfig(DEFAULT_CONFIG),
  interventionId: 'open-reserve',
  seed: 7,
  view: 'split',
  camera: 'persp',
  speed: 2,
  running: true,
  densityLayer: true,
  result: null,
  progress: null,
  savedAt: null,
  liveSource: null,
  tick: 0,
  setConfig: (fn) => {
    const c = cloneConfig(get().config)
    fn(c)
    set({ config: c, liveSource: null })
  },
  setIntervention: (interventionId) => set({ interventionId }),
  setSeed: (seed) => set({ seed }),
  setView: (view) => set({ view }),
  setCamera: (camera) => set({ camera }),
  setSpeed: (speed) => set({ speed }),
  setRunning: (running) => set({ running }),
  setDensityLayer: (densityLayer) => set({ densityLayer }),
  setLiveSource: (liveSource) => set({ liveSource }),
}))

export const configB = (s: { config: TwinConfig; interventionId: InterventionId }) => interventionById(s.interventionId).apply(s.config)
