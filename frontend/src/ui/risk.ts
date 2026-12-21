/** Semantic colour mapping for risk and load. Red is reserved for critical. */
import type { Confidence, RiskLevel } from '@/data/types'
import type { Tone } from './primitives'

export const riskVar: Record<RiskLevel, string> = {
  normal: 'var(--accent)',
  elevated: 'var(--info)',
  warning: 'var(--warning)',
  critical: 'var(--critical)',
  unknown: 'var(--text-3)',
}

export const riskTone: Record<RiskLevel, Tone> = {
  normal: 'accent',
  elevated: 'info',
  warning: 'warning',
  critical: 'critical',
  unknown: 'neutral',
}

export const confTone: Record<Confidence, Tone> = {
  high: 'accent',
  medium: 'info',
  low: 'warning',
  insufficient: 'neutral',
}

/** Resolved hex colours per theme, for canvas/WebGL consumers (MapLibre). */
export const RISK_HEX = {
  dark: { normal: '#65DFBE', elevated: '#72ADFF', warning: '#F3B860', critical: '#FF666D', unknown: '#748394' },
  light: { normal: '#138A6C', elevated: '#2F6FD0', warning: '#B9770E', critical: '#D23C45', unknown: '#7B8591' },
} as const

/** Compass label for a heading in degrees. */
export function compass(deg: number, locale: 'uz' | 'ru' | 'en') {
  const names = {
    uz: ['Shimol', 'Shimoli-sharq', 'Sharq', 'Janubi-sharq', 'Janub', 'Janubi-g‘arb', 'G‘arb', 'Shimoli-g‘arb'],
    ru: ['Север', 'Северо-восток', 'Восток', 'Юго-восток', 'Юг', 'Юго-запад', 'Запад', 'Северо-запад'],
    en: ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'],
  }[locale]
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
}

export const fmtDur = (s: number) => {
  const m = Math.floor(s / 60)
  const r = Math.round(s % 60)
  return m > 0 ? `${m}:${String(r).padStart(2, '0')}` : `${r} s`
}
