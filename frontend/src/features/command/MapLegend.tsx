/** Compact legend + layer toggles (progressive disclosure). */
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useT } from '@/i18n'
import { Icon } from '@/ui/Icon'
import { cx } from '@/ui/primitives'
import { riskVar } from '@/ui/risk'
import { useCommand } from './state'

export function MapLegend() {
  const t = useT('command')
  const tc = useT('common')
  const layers = useCommand((s) => s.layers)
  const toggle = useCommand((s) => s.toggleLayer)
  const [open, setOpen] = useState(false)
  const levels = ['normal', 'elevated', 'warning', 'critical'] as const
  return (
    <div className="material squircle pointer-events-auto w-[232px] overflow-hidden rounded-[22px]">
      <button onClick={() => setOpen((o) => !o)} className="flex h-11 w-full items-center gap-2.5 px-3.5 text-left" aria-expanded={open}>
        <Icon name="layers" size={18} className="text-text-2" />
        <span className="flex-1 text-[13px] font-[560] text-text-1">{t('layers')}</span>
        <span className="flex gap-1">
          {levels.map((l) => (
            <span key={l} className="h-2 w-2 rounded-full" style={{ background: riskVar[l] }} />
          ))}
        </span>
        <motion.span animate={{ rotate: open ? 180 : 0 }} className="text-text-3">
          <Icon name="chevronDown" size={15} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 34 }}>
            <div className="flex flex-col gap-1 px-2 pb-2">
              {(['heat', 'flows', 'cameras'] as const).map((k) => (
                <button key={k} onClick={() => toggle(k)} className="flex h-9 items-center justify-between rounded-[12px] px-2 text-[12.5px] text-text-2 hover:bg-surface-i">
                  {t(k === 'heat' ? 'layerHeat' : k === 'flows' ? 'layerFlows' : 'layerCameras')}
                  <span className={cx('relative h-[18px] w-[30px] rounded-full transition-colors', layers[k] ? 'bg-accent' : 'bg-surface-i')}>
                    <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 36 }} className={cx('absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white', layers[k] ? 'right-[2px]' : 'left-[2px]')} />
                  </span>
                </button>
              ))}
              <div className="mt-1 border-t border-line-1 px-2 pt-2.5 pb-1">
                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[11.5px] text-text-3">
                  {levels.map((l) => (
                    <span key={l} className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ background: riskVar[l] }} />
                      {tc(`risk.${l}`)}
                    </span>
                  ))}
                </div>
                <div className="mt-2.5 flex flex-col gap-1.5 text-[11.5px] text-text-3">
                  <span className="flex items-center gap-2">
                    <svg width="22" height="10">
                      <rect x="1" y="1" width="20" height="8" rx="3" fill="none" stroke="var(--text-2)" strokeWidth="1.5" />
                    </svg>
                    {t('legendObserved')}
                  </span>
                  <span className="flex items-center gap-2">
                    <svg width="22" height="10">
                      <rect x="1" y="1" width="20" height="8" rx="3" fill="none" stroke="var(--text-2)" strokeWidth="1.5" strokeDasharray="3 2" />
                    </svg>
                    {t('legendPredicted')}
                  </span>
                  <span className="flex items-center gap-2">
                    <svg width="22" height="10">
                      <defs>
                        <pattern id="lg-h" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                          <line x1="0" y1="0" x2="0" y2="4" stroke="var(--text-3)" strokeWidth="1.2" />
                        </pattern>
                      </defs>
                      <rect x="1" y="1" width="20" height="8" rx="3" fill="url(#lg-h)" stroke="var(--text-3)" strokeWidth="1" strokeDasharray="1.5 2" />
                    </svg>
                    {t('legendUnavailable')}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
