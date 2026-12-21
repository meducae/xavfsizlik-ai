/** Command Center local UI state: Future View horizon, compare mode, selection. */
import { create } from 'zustand'

export type Selection = { kind: 'zone'; id: string } | { kind: 'camera'; id: string } | null

export const STOPS = [0, 30, 60, 120, 300] as const
export const MAX_H = 300

interface CommandState {
  /** Forecast horizon in seconds (0 = current observed state). */
  h: number
  compare: boolean
  selection: Selection
  layers: { heat: boolean; flows: boolean; cameras: boolean }
  setH: (h: number) => void
  setCompare: (v: boolean) => void
  select: (s: Selection) => void
  toggleLayer: (k: keyof CommandState['layers']) => void
}

export const useCommand = create<CommandState>()((set) => ({
  h: 0,
  compare: false,
  selection: null,
  layers: { heat: true, flows: true, cameras: true },
  setH: (h) => set({ h: Math.max(0, Math.min(MAX_H, h)) }),
  setCompare: (compare) => set({ compare }),
  select: (selection) => set({ selection }),
  toggleLayer: (k) => set((s) => ({ layers: { ...s.layers, [k]: !s.layers[k] } })),
}))
