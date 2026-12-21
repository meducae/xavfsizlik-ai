/**
 * Approved intervention catalogue for Scenario B. Each one is a pure
 * transformation of the current configuration (Scenario A). These are
 * what-if simulations for operator decision support — nothing here issues a
 * physical command.
 */
import { cloneConfig } from './venue'
import type { TwinConfig } from './types'

export type InterventionId = 'open-reserve' | 'meter-inflow' | 'redirect' | 'close-west' | 'reserve-redirect'

export interface Intervention {
  id: InterventionId
  /** i18n keys in the `twin` namespace */
  titleKey: string
  bodyKey: string
  apply: (c: TwinConfig) => TwinConfig
}

export const INTERVENTIONS: Intervention[] = [
  {
    id: 'open-reserve',
    titleKey: 'iv.openReserve',
    bodyKey: 'iv.openReserve.body',
    apply: (c) => {
      const n = cloneConfig(c)
      n.exits.X4 = true
      return n
    },
  },
  {
    id: 'meter-inflow',
    titleKey: 'iv.meter',
    bodyKey: 'iv.meter.body',
    // same number of people, admitted at 70 % of the rate over a longer window
    apply: (c) => {
      const n = cloneConfig(c)
      n.inflowPmin = Math.round(c.inflowPmin * 0.7)
      n.inflowDurationS = Math.round((c.inflowDurationS * c.inflowPmin) / n.inflowPmin)
      return n
    },
  },
  {
    id: 'redirect',
    titleKey: 'iv.redirect',
    bodyKey: 'iv.redirect.body',
    apply: (c) => {
      const n = cloneConfig(c)
      n.routeWeights = { ...c.routeWeights, X1: 0.34, X2: 0.33, X3: 0.33 }
      n.adaptivity = Math.max(c.adaptivity, 0.6)
      return n
    },
  },
  {
    id: 'close-west',
    titleKey: 'iv.closeWest',
    bodyKey: 'iv.closeWest.body',
    apply: (c) => {
      const n = cloneConfig(c)
      n.corridors.west = false
      return n
    },
  },
  {
    id: 'reserve-redirect',
    titleKey: 'iv.combo',
    bodyKey: 'iv.combo.body',
    apply: (c) => {
      const n = cloneConfig(c)
      n.exits.X4 = true
      n.routeWeights = { ...c.routeWeights, X1: 0.4, X2: 0.2, X3: 0.2, X4: 0.2 }
      n.adaptivity = Math.max(c.adaptivity, 0.5)
      return n
    },
  },
]

export const interventionById = (id: InterventionId) => INTERVENTIONS.find((i) => i.id === id)!
