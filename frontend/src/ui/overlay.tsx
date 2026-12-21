/**
 * Overlay primitives: Tooltip, Popover, BottomSheet, useMediaQuery.
 * Positioned with fixed coordinates and clamped to the viewport.
 */
import { AnimatePresence, motion, useDragControls, useReducedMotion, type PanInfo } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cx, panelSpring } from './primitives'

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(q).matches : false))
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    on()
    return () => mq.removeEventListener('change', on)
  }, [q])
  return m
}

/** < 768 px: phone layout (bottom nav, sheets). */
export const useIsMobile = () => useMediaQuery('(max-width: 767px)')

/** Tooltip shown on hover/focus, placed to the given side of the anchor. */
export function Tooltip({ label, side = 'right', children, disabled }: { label: ReactNode; side?: 'right' | 'top' | 'bottom' | 'left'; children: ReactNode; disabled?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const show = () => {
    if (disabled) return
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const gap = 10
    if (side === 'right') setPos({ x: r.right + gap, y: r.top + r.height / 2 })
    else if (side === 'left') setPos({ x: r.left - gap, y: r.top + r.height / 2 })
    else if (side === 'top') setPos({ x: r.left + r.width / 2, y: r.top - gap })
    else setPos({ x: r.left + r.width / 2, y: r.bottom + gap })
  }
  const hide = () => setPos(null)
  // e.g. the nav rail expands under the pointer: the visible label makes the tooltip redundant
  useEffect(() => {
    if (disabled) setPos(null)
  }, [disabled])
  const tf =
    side === 'right' ? 'translate(0,-50%)' : side === 'left' ? 'translate(-100%,-50%)' : side === 'top' ? 'translate(-50%,-100%)' : 'translate(-50%,0)'
  return (
    <span ref={ref} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} className="inline-flex">
      {children}
      {createPortal(
        <AnimatePresence>
          {pos && (
            <motion.span
              role="tooltip"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.14 }}
              className="material-strong pointer-events-none fixed z-[200] rounded-[11px] px-2.5 py-1.5 text-[12px] font-[540] whitespace-nowrap text-text-1"
              style={{ left: pos.x, top: pos.y, transform: tf }}
            >
              {label}
            </motion.span>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </span>
  )
}

/**
 * Popover anchored to an element. Closes on outside click and Escape.
 * `align` positions relative to the anchor's bottom edge.
 */
export function Popover({
  open,
  onClose,
  anchor,
  align = 'end',
  side = 'bottom',
  width = 340,
  className,
  children,
}: {
  open: boolean
  onClose: () => void
  anchor: RefObject<HTMLElement | null>
  align?: 'start' | 'end' | 'center'
  /** 'bottom' opens below the anchor; 'right' opens to the right, growing upward from the anchor's bottom edge. */
  side?: 'bottom' | 'right'
  width?: number
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: 0, y: 0, w: width, b: 0 })
  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const r = anchor.current?.getBoundingClientRect()
      if (!r) return
      const vw = window.innerWidth
      const w = Math.min(width, vw - 24)
      if (side === 'right') {
        setPos({ x: Math.min(vw - w - 12, r.right + 12), y: 0, w, b: Math.max(12, window.innerHeight - r.bottom) })
        return
      }
      let x = align === 'end' ? r.right - w : align === 'start' ? r.left : r.left + r.width / 2 - w / 2
      x = Math.max(12, Math.min(vw - w - 12, x))
      setPos({ x, y: r.bottom + 10, w, b: 0 })
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open, anchor, align, width, side])
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const tgt = e.target as Node
      if (ref.current?.contains(tgt) || anchor.current?.contains(tgt)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, anchor])
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, y: -6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.985 }}
          transition={{ type: 'spring', stiffness: 520, damping: 40 }}
          className={cx('material-strong squircle fixed z-[150] overflow-hidden rounded-[22px]', className)}
          style={
            side === 'right'
              ? { left: pos.x, bottom: pos.b, width: pos.w, maxHeight: `calc(100dvh - ${pos.b + 16}px)`, transformOrigin: 'bottom left' }
              : { left: pos.x, top: pos.y, width: pos.w, maxHeight: `calc(100dvh - ${pos.y + 16}px)`, transformOrigin: align === 'end' ? 'top right' : 'top left' }
          }
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/**
 * Draggable bottom sheet for phones. Snaps between `peek` and `full`
 * heights; dragging below peek dismisses when `onClose` is provided.
 */
export function BottomSheet({
  open,
  onClose,
  peek = 0.42,
  full = 0.88,
  bottomInset = 0,
  children,
  label,
}: {
  open: boolean
  onClose?: () => void
  peek?: number
  full?: number
  bottomInset?: number
  children: ReactNode
  label: string
}) {
  const controls = useDragControls()
  const reduce = useReducedMotion()
  const [vh, setVh] = useState(() => window.innerHeight)
  const [snap, setSnap] = useState<'peek' | 'full'>('peek')
  useEffect(() => {
    const on = () => setVh(window.innerHeight)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  useEffect(() => {
    if (open) setSnap('peek')
  }, [open])
  const height = Math.round(vh * full)
  const yFor = useCallback((s: 'peek' | 'full') => (s === 'full' ? 0 : height - Math.round(vh * peek)), [height, vh, peek])
  const onDragEnd = (_: unknown, info: PanInfo) => {
    const cur = yFor(snap) + info.offset.y
    const v = info.velocity.y
    if (onClose && (cur > yFor('peek') + 80 || (v > 900 && snap === 'peek'))) return onClose()
    if (v < -400) return setSnap('full')
    if (v > 400) return setSnap('peek')
    setSnap(cur < yFor('peek') / 2 ? 'full' : 'peek')
  }
  // portal: a transformed ancestor (workspace transition) would otherwise capture `fixed` and the stacking order
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.section
          aria-label={label}
          role="dialog"
          drag="y"
          dragListener={false}
          dragControls={controls}
          dragConstraints={{ top: 0, bottom: height }}
          dragElastic={0.08}
          onDragEnd={onDragEnd}
          initial={{ y: height }}
          animate={{ y: yFor(snap) }}
          exit={{ y: height }}
          transition={reduce ? { duration: 0 } : panelSpring}
          className="material-strong fixed inset-x-0 z-[60] flex flex-col overflow-hidden rounded-t-[30px]"
          style={{ height, bottom: bottomInset }}
        >
          <div
            className="flex shrink-0 cursor-grab touch-none justify-center pt-2.5 pb-2 active:cursor-grabbing"
            onPointerDown={(e) => controls.start(e)}
            onDoubleClick={() => setSnap((s) => (s === 'peek' ? 'full' : 'peek'))}
          >
            <span className="h-1.5 w-10 rounded-full bg-line-3" />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        </motion.section>
      )}
    </AnimatePresence>,
    document.body,
  )
}
