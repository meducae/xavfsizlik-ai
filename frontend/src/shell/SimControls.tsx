/** Simulation status: mode badge, play/pause, speed, scenario, sim clock. */
import { useRef, useState } from 'react'
import { useT } from '@/i18n'
import { SPEEDS, fmtSimTime, useWorld } from '@/data/store'
import { useAppStore } from '@/store/app'
import type { ScenarioId } from '@/data/types'
import { Icon } from '@/ui/Icon'
import { Popover, Tooltip } from '@/ui/overlay'
import { Button, Label, Segmented, SimBadge, cx } from '@/ui/primitives'

const MONTHS = {
  uz: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'],
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
}

export function simDate(t: number, clockStart: number, locale: 'uz' | 'ru' | 'en') {
  const d = new Date(clockStart + t * 1000 + 5 * 3600 * 1000)
  return `${d.getUTCDate()} ${MONTHS[locale][d.getUTCMonth()]}`
}

const SCENARIOS: ScenarioId[] = ['navruz-evening', 'metro-disruption', 'normal-day']

export function SimControls({ compact }: { compact?: boolean }) {
  const t = useT('shell')
  const tc = useT('common')
  const running = useWorld((s) => s.running)
  const speed = useWorld((s) => s.speed)
  const scenario = useWorld((s) => s.scenario)
  const finished = useWorld((s) => s.finished)
  const simT = useWorld((s) => s.t)
  const seed = useWorld((s) => s.seed)
  const { play, pause, setSpeed, reset } = useWorld.getState()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const progress = Math.min(1, simT / scenario.durationS)

  return (
    <div className="material flex h-12 items-center gap-1 rounded-[20px] pr-1.5 pl-2">
      {!compact && (
        <Tooltip label={tc('simModeHint')} side="bottom">
          <SimBadge label={tc('simMode')} className="mr-1" />
        </Tooltip>
      )}
      <button
        onClick={() => (running ? pause() : play())}
        disabled={finished}
        aria-label={running ? t('pause') : t('play')}
        title={running ? t('pause') : t('play')}
        className="grid h-9 w-9 place-items-center rounded-[13px] text-text-1 transition-colors hover:bg-surface-i disabled:opacity-40"
      >
        <Icon name={running ? 'pause' : 'play'} size={16} />
      </button>
      <button
        ref={ref}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 items-center gap-2 rounded-[13px] px-2.5 transition-colors hover:bg-surface-i"
        aria-label={t('scenario')}
      >
        <span className="relative h-[22px] w-[22px]">
          <svg viewBox="0 0 22 22" className="absolute inset-0 -rotate-90">
            <circle cx="11" cy="11" r="9" fill="none" stroke="var(--line-2)" strokeWidth="2" />
            <circle cx="11" cy="11" r="9" fill="none" stroke="var(--sim)" strokeWidth="2" strokeLinecap="round" strokeDasharray={`${progress * 56.5} 56.5`} />
          </svg>
        </span>
        <span className="flex flex-col items-start leading-none">
          <span className="font-mono text-[13px] font-[500] text-text-1 tabular">{fmtSimTime(simT, scenario.clockStart)}</span>
          <span className="mt-1 text-[10.5px] font-[520] text-text-3">
            {simDate(simT, scenario.clockStart, useAppStore.getState().locale)} · {speed}×
          </span>
        </span>
        <Icon name="chevronDown" size={14} className="text-text-3" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} width={340}>
        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Label>{t('simTime')}</Label>
              <div className="mt-1 font-mono text-[22px] font-[500] tracking-tight text-text-1 tabular">{fmtSimTime(simT, scenario.clockStart)}</div>
              <div className="type-support text-text-3">
                {simDate(simT, scenario.clockStart, useAppStore.getState().locale)} · t = {Math.floor(simT / 60)}:{String(simT % 60).padStart(2, '0')} / {scenario.durationS / 60}:00
              </div>
            </div>
            <SimBadge label={tc('simMode')} />
          </div>
          {finished && <div className="rounded-[14px] bg-sim-soft px-3 py-2 type-support text-sim">{t('finished')}</div>}
          <div>
            <Label className="mb-2">{t('speed')}</Label>
            <Segmented layoutId="sim-speed" value={speed} onChange={setSpeed} options={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))} />
          </div>
          <div>
            <Label className="mb-2">{t('scenario')}</Label>
            <div className="flex flex-col gap-1">
              {SCENARIOS.map((id) => (
                <button
                  key={id}
                  onClick={() => {
                    reset(id)
                    setOpen(false)
                  }}
                  className={cx(
                    'flex h-10 items-center justify-between rounded-[13px] px-3 text-left text-[13.5px] transition-colors',
                    id === scenario.id ? 'bg-surface-i text-text-1' : 'text-text-2 hover:bg-surface-2',
                  )}
                >
                  {tc(`scenario.${id}`)}
                  {id === scenario.id && <Icon name="check" size={16} className="text-accent" />}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-line-1 pt-3">
            <span className="type-support text-text-3">
              {t('seed')}: <span className="font-mono text-text-2">{seed}</span>
            </span>
            <Button size="sm" icon="reset" onClick={() => reset(scenario.id)}>
              {t('reset')}
            </Button>
          </div>
          <p className="type-support text-text-3">{tc('simModeHint')}</p>
        </div>
      </Popover>
    </div>
  )
}
