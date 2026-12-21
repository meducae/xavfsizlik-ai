/** Step-by-step calibration controls shown beside the feed. */
import { motion } from 'motion/react'
import { useState } from 'react'
import type { Calibration, Camera } from '@/data/types'
import { useT } from '@/i18n'
import { Icon, type IconName } from '@/ui/Icon'
import { Button, Pill, cx, spring } from '@/ui/primitives'
import type { CalStep } from './CalibrationEditor'
import { validateCalibration } from './validate'

const STEPS: { id: CalStep; icon: IconName }[] = [
  { id: 'polygon', icon: 'zone' },
  { id: 'line', icon: 'line' },
  { id: 'reference', icon: 'ruler' },
  { id: 'capacity', icon: 'user' },
]

export function CalibrationPanel({
  camera,
  draft,
  onDraft,
  step,
  onStep,
  canEdit,
  onSave,
  onCancel,
}: {
  camera: Camera
  draft: Calibration
  onDraft: (c: Calibration) => void
  step: CalStep
  onStep: (s: CalStep) => void
  canEdit: boolean
  onSave: (c: Calibration) => void
  onCancel: () => void
}) {
  const t = useT('cameras')
  const [checked, setChecked] = useState<Calibration | null>(null)
  const zone = draft.zones[0]
  const line = draft.lines[0]
  const done: Record<CalStep, boolean> = {
    polygon: (zone?.polygon.length ?? 0) >= 3,
    line: !!line,
    reference: !!draft.reference,
    capacity: (zone?.capacity ?? 0) > 0,
  }
  const update = (c: Calibration) => {
    setChecked(null)
    onDraft(c)
  }
  // metric scale along the reference segment, on a 1920×1080 source frame
  const scale =
    draft.reference && draft.reference.meters > 0
      ? Math.hypot((draft.reference.a[0] - draft.reference.b[0]) * 1920, (draft.reference.a[1] - draft.reference.b[1]) * 1080) / draft.reference.meters
      : null

  const status = checked ?? null

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-5 pt-5 pb-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="type-section">{t('cal.title')}</h2>
          <span className="type-mono text-text-3">{camera.id}</span>
        </div>
        <p className="type-support mt-1.5 text-text-3">{t('cal.intro')}</p>
        {!canEdit && (
          <div className="mt-3 flex items-start gap-2 rounded-[14px] bg-warning-soft px-3 py-2.5 text-[12.5px] text-warning">
            <Icon name="shield" size={16} className="mt-px shrink-0" />
            {t('cal.noPermission')}
          </div>
        )}
      </div>

      <ol className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 pb-3">
        {STEPS.map((s, i) => {
          const active = s.id === step
          return (
            <li key={s.id}>
              <button
                onClick={() => onStep(s.id)}
                className={cx(
                  'relative flex w-full items-center gap-3 rounded-[18px] px-3 py-2.5 text-left transition-colors duration-150',
                  active ? 'text-text-1' : 'text-text-2 hover:bg-surface-2',
                )}
              >
                {active && <motion.span layoutId="cal-step" transition={spring} className="absolute inset-0 -z-0 rounded-[18px] bg-surface-2 shadow-[inset_0_0_0_1px_var(--line-2)]" />}
                <span
                  className={cx(
                    'relative grid h-8 w-8 shrink-0 place-items-center rounded-[11px]',
                    done[s.id] ? 'bg-accent-soft text-accent' : 'bg-surface-i text-text-3',
                  )}
                >
                  {done[s.id] ? <Icon name="check" size={16} /> : <span className="type-mono text-[12px]">{i + 1}</span>}
                </span>
                <span className="relative min-w-0 flex-1">
                  <span className="type-card block">{t(`cal.step.${s.id}`)}</span>
                  {active && s.id !== 'capacity' && <span className="type-support block text-text-3">{t(`cal.step.${s.id}Hint`)}</span>}
                </span>
                <Icon name={s.icon} size={17} className="relative text-text-3" />
              </button>
              {active && (
                <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className="px-3 pt-2 pb-1">
                  {s.id === 'polygon' && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="type-mono text-text-2">{t('cal.points', { n: zone?.polygon.length ?? 0 })}</span>
                      <Button size="sm" variant="ghost" icon="reset" disabled={!canEdit} onClick={() => update({ ...draft, zones: zone ? [{ ...zone, polygon: [] }] : [] })}>
                        {t('cal.clear')}
                      </Button>
                    </div>
                  )}
                  {s.id === 'line' && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="type-support text-text-2">{line ? t('cal.inSide', { side: t(line.inSide === 'left' ? 'cal.left' : 'cal.right') }) : '—'}</span>
                      <div className="flex gap-1.5">
                        <Button size="sm" variant="secondary" icon="flow" disabled={!line || !canEdit} onClick={() => line && update({ ...draft, lines: [{ ...line, inSide: line.inSide === 'left' ? 'right' : 'left' }] })}>
                          {t('cal.flip')}
                        </Button>
                        <Button size="sm" variant="ghost" icon="reset" disabled={!line || !canEdit} onClick={() => update({ ...draft, lines: [] })}>
                          {t('cal.clear')}
                        </Button>
                      </div>
                    </div>
                  )}
                  {s.id === 'reference' && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <NumberField
                          value={draft.reference?.meters ?? 10}
                          disabled={!draft.reference || !canEdit}
                          step={0.5}
                          onChange={(v) => draft.reference && update({ ...draft, reference: { ...draft.reference, meters: v } })}
                        />
                        <span className="type-support text-text-3">{t('cal.meters')}</span>
                        <Button size="sm" variant="ghost" icon="reset" className="ml-auto" disabled={!draft.reference || !canEdit} onClick={() => update({ ...draft, reference: null })}>
                          {t('cal.clear')}
                        </Button>
                      </div>
                      {scale !== null && <div className="type-mono text-text-3">{t('cal.scale', { v: scale.toFixed(1) })}</div>}
                    </div>
                  )}
                  {s.id === 'capacity' && zone && (
                    <div className="flex items-center gap-2">
                      <NumberField value={zone.capacity} step={10} disabled={!canEdit} onChange={(v) => update({ ...draft, zones: [{ ...zone, capacity: v }] })} />
                      <span className="type-support text-text-3">{t('cal.persons')}</span>
                    </div>
                  )}
                </motion.div>
              )}
            </li>
          )
        })}
      </ol>

      <div className="border-t border-line-1 px-5 py-4">
        {status && (
          <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mb-3 space-y-1.5">
            <Pill tone={status.status === 'valid' ? 'accent' : status.status === 'invalid' ? 'critical' : 'warning'} dot>
              {t(`cal.status.${status.status}`)}
            </Pill>
            {status.issues.map((k) => (
              <div key={k} className="type-support flex items-start gap-1.5 text-text-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-text-3" />
                {t(k)}
              </div>
            ))}
          </motion.div>
        )}
        <div className="flex items-center gap-2">
          <Button variant="secondary" icon="check" onClick={() => setChecked(validateCalibration(draft))}>
            {t('cal.validate')}
          </Button>
          <Button
            variant="primary"
            disabled={!canEdit}
            onClick={() => {
              const v = validateCalibration(draft)
              setChecked(v)
              if (v.status !== 'invalid') onSave({ ...v, updatedAt: Date.now() })
            }}
          >
            {t('cal.save')}
          </Button>
          <Button variant="ghost" className="ml-auto" onClick={onCancel}>
            {t('cal.cancel')}
          </Button>
        </div>
      </div>
    </div>
  )
}

function NumberField({ value, onChange, step = 1, disabled }: { value: number; onChange: (v: number) => void; step?: number; disabled?: boolean }) {
  return (
    <input
      type="number"
      inputMode="decimal"
      value={Number.isFinite(value) ? value : ''}
      step={step}
      disabled={disabled}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="type-mono h-9 w-28 rounded-[var(--radius-input)] bg-surface-2 px-3 text-text-1 shadow-[inset_0_0_0_1px_var(--line-2)] outline-none focus-visible:shadow-[inset_0_0_0_1.5px_var(--accent)] disabled:opacity-50"
    />
  )
}
