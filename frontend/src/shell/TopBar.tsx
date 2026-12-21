/** Floating top controls. Two clusters, the map centre stays clear. */
import { useRef, useState } from 'react'
import { useT } from '@/i18n'
import { useWorld } from '@/data/store'
import { useAppStore } from '@/store/app'
import { Icon } from '@/ui/Icon'
import { Popover } from '@/ui/overlay'
import { Label, cx } from '@/ui/primitives'
import { riskVar } from '@/ui/risk'
import { SearchBox } from './SearchBox'
import { SimControls } from './SimControls'
import { HealthChip, Notifications } from './Notifications'

export function LocationSelector() {
  const t = useT('shell')
  const venue = useWorld((s) => s.venue)
  const zones = useWorld((s) => s.zones)
  const navigate = useAppStore((s) => s.navigate)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={ref} onClick={() => setOpen((o) => !o)} className="material flex h-12 items-center gap-3 rounded-[20px] pr-3 pl-3.5 text-left" aria-label={t('locationTitle')}>
        <span className="grid h-8 w-8 place-items-center rounded-[12px] bg-accent-soft text-accent">
          <Icon name="pin" size={17} />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="text-[11px] font-[540] text-text-3">{t('city')}</span>
          <span className="text-[13.5px] font-[580] whitespace-nowrap text-text-1">{t('venue')}</span>
        </span>
        <Icon name="chevronDown" size={15} className="ml-1 text-text-3" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} align="start" width={340}>
        <div className="p-2">
          <div className="px-3 pt-2.5 pb-2">
            <Label>{t('locationTitle')}</Label>
            <div className="mt-1 type-card">
              {t('city')} · {t('venue')}
            </div>
            <div className="type-support text-text-3">{t('zonesCount', { n: venue.zones.length, c: venue.cameras.length })}</div>
          </div>
          {venue.zones.map((z) => {
            const rt = zones[z.id]
            return (
              <button
                key={z.id}
                onClick={() => {
                  navigate('command', { zoneId: z.id })
                  setOpen(false)
                }}
                className="flex w-full items-center gap-3 rounded-[14px] px-3 py-2 text-left hover:bg-surface-i"
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: riskVar[rt?.risk ?? 'unknown'] }} />
                <span className="min-w-0 flex-1 truncate text-[13.5px] text-text-1">{z.name}</span>
                <span className="font-mono text-[12px] text-text-3 tabular">{rt?.obs ? `${Math.round((rt.load ?? 0) * 100)}%` : '—'}</span>
              </button>
            )
          })}
          <div className="mx-3 mt-2 border-t border-line-1 pt-2.5 pb-1.5 type-support text-text-3">{t('locationOnly')}</div>
        </div>
      </Popover>
    </>
  )
}

export function TopBar() {
  return (
    <div className="pointer-events-none absolute top-3 right-3 left-[96px] z-30 flex items-start justify-between gap-3">
      <div className="pointer-events-auto flex min-w-0 items-center gap-2.5">
        <LocationSelector />
        <SearchBox />
      </div>
      <div className={cx('pointer-events-auto flex items-center gap-2.5')}>
        <SimControls />
        <Notifications />
        <HealthChip />
      </div>
    </div>
  )
}
