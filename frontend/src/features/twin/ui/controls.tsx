/** Small form controls for the twin panels (feature-local). */
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { cx, spring } from '@/ui/primitives'

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-45',
        checked ? 'bg-accent' : 'bg-surface-i shadow-[inset_0_0_0_1px_var(--line-2)]',
      )}
    >
      <motion.span
        layout
        transition={spring}
        className={cx('absolute top-[3px] h-4 w-4 rounded-full shadow-1', checked ? 'right-[3px] bg-[var(--text-on-accent)]' : 'left-[3px] bg-text-2')}
      />
    </button>
  )
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  disabled,
  hint,
}: {
  label: ReactNode
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  format: (v: number) => string
  disabled?: boolean
  hint?: ReactNode
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <label className={cx('block', disabled && 'opacity-50')}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="type-support text-text-2">{label}</span>
        <span className="type-mono text-text-1">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="twin-range w-full"
        style={{ ['--pct' as string]: `${pct}%` }}
      />
      {hint && <div className="type-support mt-1 text-text-3">{hint}</div>}
    </label>
  )
}

export function Section({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-line-1 px-5 py-4 last:border-b-0">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="type-label uppercase text-text-3">{title}</h3>
        {aside}
      </div>
      <div className="space-y-3.5">{children}</div>
    </section>
  )
}

/** Global CSS for the range input (scoped by class). */
export const rangeCss = `
.twin-range{appearance:none;-webkit-appearance:none;height:22px;background:transparent;cursor:pointer}
.twin-range:disabled{cursor:default}
.twin-range::-webkit-slider-runnable-track{height:6px;border-radius:999px;background:linear-gradient(to right,var(--accent) 0,var(--accent) var(--pct),var(--surface-interactive) var(--pct))}
.twin-range::-moz-range-track{height:6px;border-radius:999px;background:var(--surface-interactive)}
.twin-range::-moz-range-progress{height:6px;border-radius:999px;background:var(--accent)}
.twin-range::-webkit-slider-thumb{-webkit-appearance:none;margin-top:-6px;width:18px;height:18px;border-radius:999px;background:var(--text-1);box-shadow:0 0 0 4px color-mix(in oklab,var(--accent),transparent 78%),0 1px 3px rgb(0 0 0/.35);transition:transform .15s}
.twin-range::-moz-range-thumb{width:18px;height:18px;border:0;border-radius:999px;background:var(--text-1);box-shadow:0 0 0 4px color-mix(in oklab,var(--accent),transparent 78%)}
.twin-range:active::-webkit-slider-thumb{transform:scale(1.12)}
`
