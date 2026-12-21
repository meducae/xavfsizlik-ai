/**
 * Interactive drawing layer placed over a CameraFeed. Edits a draft
 * calibration in normalised image coordinates.
 */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { Calibration, ImgPt } from '@/data/types'

export type CalStep = 'polygon' | 'line' | 'reference' | 'capacity'

type Drag = { kind: 'poly'; i: number } | { kind: 'line' | 'ref'; end: 'a' | 'b' } | null

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

export function CalibrationEditor({ draft, step, onChange }: { draft: Calibration; step: CalStep; onChange: (c: Calibration) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<Drag>(null)
  const [pending, setPending] = useState<ImgPt | null>(null)
  const [hover, setHover] = useState<ImgPt | null>(null)
  const [size, setSize] = useState({ w: 1, h: 1 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width || 1, h: e.contentRect.height || 1 }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // a step change abandons a half-drawn segment
  useEffect(() => setPending(null), [step])

  const toPt = (e: RPointerEvent): ImgPt => {
    const r = ref.current!.getBoundingClientRect()
    return [clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height)]
  }

  const zone = draft.zones[0]
  const poly = zone?.polygon ?? []
  const line = draft.lines[0]
  const refSeg = draft.reference

  const setPoly = (p: ImgPt[]) => {
    const z = zone ?? { id: 'roi-1', name: 'Hudud', polygon: [], capacity: 300 }
    onChange({ ...draft, zones: [{ ...z, polygon: p }, ...draft.zones.slice(1)] })
  }

  const onDown = (e: RPointerEvent) => {
    if (step === 'capacity') return
    const p = toPt(e)
    if (step === 'polygon') {
      setPoly([...poly, p])
      return
    }
    // two-click segment (line / reference)
    if (!pending) {
      setPending(p)
      return
    }
    if (step === 'line') {
      onChange({ ...draft, lines: [{ id: line?.id ?? 'line-1', name: line?.name ?? 'Kirish chizig‘i', a: pending, b: p, inSide: line?.inSide ?? 'left' }] })
    } else {
      onChange({ ...draft, reference: { a: pending, b: p, meters: refSeg?.meters ?? 10 } })
    }
    setPending(null)
  }

  const onMove = (e: RPointerEvent) => {
    const p = toPt(e)
    setHover(p)
    if (!drag) return
    if (drag.kind === 'poly') setPoly(poly.map((q, i) => (i === drag.i ? p : q)))
    if (drag.kind === 'line' && line) onChange({ ...draft, lines: [{ ...line, [drag.end]: p }] })
    if (drag.kind === 'ref' && refSeg) onChange({ ...draft, reference: { ...refSeg, [drag.end]: p } })
  }

  const handle = (d: Drag, x: number, y: number, active: boolean, color: string, onDouble?: () => void) => (
    <circle
      cx={x * size.w}
      cy={y * size.h}
      r={active ? 6.5 : 5}
      fill="#0b1016"
      stroke={color}
      strokeWidth={1.8}
      style={{ cursor: active ? 'grab' : 'default', pointerEvents: active ? 'auto' : 'none' }}
      onPointerDown={(e) => {
        e.stopPropagation()
        ;(e.target as Element).setPointerCapture(e.pointerId)
        setDrag(d)
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onDouble?.()
      }}
    />
  )

  const P = (p: ImgPt) => `${p[0] * size.w},${p[1] * size.h}`
  const accent = 'rgb(101 223 190)'
  const info = 'rgb(114 173 255)'
  const warn = 'rgb(243 184 96)'

  return (
    <div
      ref={ref}
      className="absolute inset-0 z-10"
      style={{ cursor: step === 'capacity' ? 'default' : 'crosshair', touchAction: 'none' }}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={() => setDrag(null)}
      onPointerLeave={() => setHover(null)}
    >
      <svg className="absolute inset-0" width={size.w} height={size.h}>
        <rect width={size.w} height={size.h} fill="rgb(4 6 9 / 0.18)" />
        {poly.length >= 2 && (
          <polygon
            points={poly.map(P).join(' ')}
            fill={step === 'polygon' ? 'rgb(101 223 190 / 0.12)' : 'rgb(101 223 190 / 0.06)'}
            stroke={accent}
            strokeWidth={step === 'polygon' ? 1.6 : 1}
            strokeDasharray={poly.length < 3 ? '4 4' : undefined}
            strokeLinejoin="round"
          />
        )}
        {line && (
          <line x1={line.a[0] * size.w} y1={line.a[1] * size.h} x2={line.b[0] * size.w} y2={line.b[1] * size.h} stroke={info} strokeWidth={step === 'line' ? 2 : 1.3} strokeLinecap="round" />
        )}
        {refSeg && (
          <g>
            <line
              x1={refSeg.a[0] * size.w}
              y1={refSeg.a[1] * size.h}
              x2={refSeg.b[0] * size.w}
              y2={refSeg.b[1] * size.h}
              stroke={warn}
              strokeWidth={step === 'reference' ? 2 : 1.3}
              strokeDasharray="6 4"
              strokeLinecap="round"
            />
            <text
              x={((refSeg.a[0] + refSeg.b[0]) / 2) * size.w}
              y={((refSeg.a[1] + refSeg.b[1]) / 2) * size.h - 9}
              textAnchor="middle"
              fontSize={11.5}
              fontFamily="IBM Plex Mono, monospace"
              fill={warn}
              style={{ paintOrder: 'stroke', stroke: 'rgb(4 6 9 / 0.8)', strokeWidth: 3 }}
            >
              {refSeg.meters} m
            </text>
          </g>
        )}
        {pending && hover && (
          <line x1={pending[0] * size.w} y1={pending[1] * size.h} x2={hover[0] * size.w} y2={hover[1] * size.h} stroke={step === 'line' ? info : warn} strokeWidth={1.4} strokeDasharray="3 4" />
        )}
        {poly.map((p, i) =>
          handle({ kind: 'poly', i }, p[0], p[1], step === 'polygon', accent, () => setPoly(poly.filter((_, j) => j !== i))),
        )}
        {line && (
          <>
            {handle({ kind: 'line', end: 'a' }, line.a[0], line.a[1], step === 'line', info)}
            {handle({ kind: 'line', end: 'b' }, line.b[0], line.b[1], step === 'line', info)}
          </>
        )}
        {refSeg && (
          <>
            {handle({ kind: 'ref', end: 'a' }, refSeg.a[0], refSeg.a[1], step === 'reference', warn)}
            {handle({ kind: 'ref', end: 'b' }, refSeg.b[0], refSeg.b[1], step === 'reference', warn)}
          </>
        )}
        {pending && <circle cx={pending[0] * size.w} cy={pending[1] * size.h} r={5} fill={step === 'line' ? info : warn} />}
      </svg>
    </div>
  )
}
