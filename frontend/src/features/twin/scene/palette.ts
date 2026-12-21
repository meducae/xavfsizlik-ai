/** Scene palette derived from the design tokens, re-read when the theme changes. */
import { Color } from 'three'

export interface ScenePalette {
  dark: boolean
  bg: string
  ground: string
  floor: string
  wall: string
  wallTop: string
  block: string
  column: string
  desk: string
  podium: string
  accent: string
  warning: string
  critical: string
  info: string
  text2: string
  text3: string
  line: string
}

const v = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

export function readPalette(): ScenePalette {
  const dark = document.documentElement.dataset.theme !== 'light'
  const mix = (a: string, b: string, t: number) => '#' + new Color(a).lerp(new Color(b), t).getHexString()
  const bg = v('--bg') || '#080b0f'
  const s2 = v('--surface-2') || '#151c24'
  const si = v('--surface-interactive') || '#202a35'
  const accent = v('--accent') || '#65dfbe'
  return dark
    ? {
        dark,
        bg,
        ground: v('--map-bg') || '#0b1016',
        floor: mix(s2, '#ffffff', 0.07),
        wall: mix(si, '#ffffff', 0.3),
        wallTop: mix(si, '#ffffff', 0.4),
        block: mix(si, '#ffffff', 0.18),
        column: mix(si, '#ffffff', 0.34),
        desk: mix(v('--accent-dark') || '#163d35', '#000000', 0.15),
        podium: mix(s2, '#ffffff', 0.08),
        accent,
        warning: v('--warning') || '#f3b860',
        critical: v('--critical') || '#ff666d',
        info: v('--info') || '#72adff',
        text2: v('--text-2') || '#a0acba',
        text3: v('--text-3') || '#748394',
        line: 'rgba(255,255,255,0.07)',
      }
    : {
        dark,
        bg,
        ground: v('--map-bg') || '#e9e8e3',
        floor: '#f6f5f1',
        wall: '#d9d6cf',
        wallTop: '#efede8',
        block: '#cfcbc3',
        column: '#e2dfd8',
        desk: mix(v('--accent-dark') || '#d4ece4', '#ffffff', 0.1),
        podium: '#ebe9e3',
        accent,
        warning: v('--warning') || '#b9770e',
        critical: v('--critical') || '#d23c45',
        info: v('--info') || '#2f6fd0',
        text2: v('--text-2') || '#4f5965',
        text3: v('--text-3') || '#7b8591',
        line: 'rgba(20,24,30,0.07)',
      }
}

/** Density colour ramp: calm accent → amber → critical. t in 0..1 */
export function rampColor(p: ScenePalette, t: number, out: Color) {
  const a = new Color(p.accent)
  const w = new Color(p.warning)
  const c = new Color(p.critical)
  if (t <= 0.5) out.copy(a).lerp(w, t / 0.5)
  else out.copy(w).lerp(c, (t - 0.5) / 0.5)
  return out
}
