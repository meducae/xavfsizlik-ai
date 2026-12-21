/**
 * Base UI primitives. Stable props API shared by all workspaces; visual
 * refinements happen here, not in feature code.
 */
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { forwardRef, useEffect, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

export const spring = { type: 'spring', stiffness: 420, damping: 38, mass: 0.9 } as const
export const panelSpring = { type: 'spring', stiffness: 300, damping: 34, mass: 1 } as const

// --- Button ---------------------------------------------------------------------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  icon?: IconName
  iconRight?: IconName
}

const variantCls: Record<Variant, string> = {
  primary: 'bg-accent text-[var(--text-on-accent)] hover:bg-accent-hover',
  secondary: 'bg-surface-i text-text-1 hover:bg-[color-mix(in_oklab,var(--surface-interactive),white_6%)] shadow-[inset_0_0_0_1px_var(--line-2)]',
  ghost: 'bg-transparent text-text-2 hover:text-text-1 hover:bg-surface-i',
  danger: 'bg-critical-soft text-critical hover:bg-[color-mix(in_oklab,var(--critical-soft),var(--critical)_14%)]',
}
const sizeCls: Record<Size, string> = {
  sm: 'h-8 px-3 gap-1.5 text-[12.5px] rounded-[12px]',
  md: 'h-10 px-4 gap-2 text-[13.5px] rounded-[var(--radius-button)]',
  lg: 'h-12 px-5 gap-2.5 text-[14.5px] rounded-[17px]',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, iconRight, className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cx(
        'squircle inline-flex shrink-0 select-none items-center justify-center font-[560] tracking-[-0.005em] whitespace-nowrap',
        'transition-[background-color,color,transform,box-shadow] duration-150 ease-[var(--ease-out)] active:scale-[0.97]',
        'disabled:pointer-events-none disabled:opacity-45',
        variantCls[variant],
        sizeCls[size],
        className,
      )}
      {...rest}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 16 : 18} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === 'sm' ? 16 : 18} />}
    </button>
  )
})

export function IconButton({
  icon,
  label,
  size = 40,
  active,
  className,
  ...rest
}: { icon: IconName; label: string; size?: number; active?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cx(
        'squircle inline-flex shrink-0 items-center justify-center rounded-[14px] transition-[background-color,color,transform] duration-150 active:scale-[0.94]',
        active ? 'bg-accent-soft text-accent' : 'text-text-2 hover:bg-surface-i hover:text-text-1',
        className,
      )}
      style={{ width: size, height: size }}
      {...rest}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} />
    </button>
  )
}

// --- Panel (floating material) --------------------------------------------------------
export function Panel({
  className,
  strong,
  children,
  ...rest
}: { strong?: boolean } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx(strong ? 'material-strong' : 'material', 'squircle rounded-[var(--radius-panel)]', className)} {...rest}>
      {children}
    </div>
  )
}

/** Non-floating surface for content areas (cards inside workspaces). */
export function Surface({ className, children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('squircle rounded-[var(--radius-card)] bg-surface-1 shadow-[inset_0_0_0_1px_var(--line-1)]', className)} {...rest}>
      {children}
    </div>
  )
}

// --- Pill / status --------------------------------------------------------------------
export type Tone = 'neutral' | 'accent' | 'info' | 'warning' | 'critical' | 'sim'
const toneCls: Record<Tone, string> = {
  neutral: 'bg-surface-i text-text-2',
  accent: 'bg-accent-soft text-accent',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
  critical: 'bg-critical-soft text-critical',
  sim: 'bg-sim-soft text-sim',
}

export function Pill({ tone = 'neutral', dot, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: ReactNode }) {
  return (
    <span className={cx('inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-[560] tracking-[0.01em] whitespace-nowrap', toneCls[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

/**
 * Mandatory marker for simulated data. Place it on every screen/panel that
 * shows simulator output. Text comes from the caller (localised).
 */
export function SimBadge({ label, className }: { label: string; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-[600] uppercase tracking-[0.06em] whitespace-nowrap',
        'bg-sim-soft text-sim shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--sim),transparent_70%)]',
        className,
      )}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <circle cx="5" cy="5" r="3.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2 1.6" />
      </svg>
      {label}
    </span>
  )
}

// --- Segmented control -------------------------------------------------------------------
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  size = 'md',
  layoutId,
  className,
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  size?: 'sm' | 'md'
  layoutId: string
  className?: string
}) {
  return (
    <div className={cx('relative inline-flex rounded-[14px] bg-surface-2 p-1 shadow-[inset_0_0_0_1px_var(--line-1)]', className)} role="tablist">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'relative z-0 rounded-[10px] font-[560] whitespace-nowrap transition-colors duration-150',
              size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3.5 text-[13px]',
              active ? 'text-text-1' : 'text-text-3 hover:text-text-2',
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={spring}
                className="absolute inset-0 -z-10 rounded-[10px] bg-surface-i shadow-[inset_0_1px_0_var(--highlight),inset_0_0_0_1px_var(--line-2)]"
              />
            )}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

// --- Animated number (numeric interpolation) ------------------------------------------------
export function AnimatedNumber({ value, digits = 0, className }: { value: number; digits?: number; className?: string }) {
  const reduce = useReducedMotion()
  const mv = useMotionValue(value)
  const text = useTransform(mv, (v) => v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/,/g, ' '))
  useEffect(() => {
    if (reduce) {
      mv.set(value)
      return
    }
    const c = animate(mv, value, { duration: 0.45, ease: [0.22, 1, 0.36, 1] })
    return () => c.stop()
  }, [value, reduce, mv])
  return <motion.span className={cx('tabular', className)}>{text}</motion.span>
}

// --- Section label ---------------------------------------------------------------------------
export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('type-label uppercase text-text-3', className)}>{children}</div>
}

/** Empty / unavailable state. Never fill gaps with invented values. */
export function EmptyState({ icon = 'eyeOff', title, body, className }: { icon?: IconName; title: string; body?: string; className?: string }) {
  return (
    <div className={cx('flex flex-col items-center justify-center gap-2 px-6 py-10 text-center', className)}>
      <div className="grid h-11 w-11 place-items-center rounded-[15px] bg-surface-2 text-text-3">
        <Icon name={icon} size={20} />
      </div>
      <div className="type-card text-text-1">{title}</div>
      {body && <div className="type-support max-w-[320px] text-text-3">{body}</div>}
    </div>
  )
}
