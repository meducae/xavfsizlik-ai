/**
 * Camera Intelligence workspace — "Kameralar".
 * Synthetic feeds of simulated cameras, layouts, analysis layers, synchronised
 * recorded playback and calibration tools.
 */
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useWorld } from '@/data/store'
import type { Calibration } from '@/data/types'
import { useT } from '@/i18n'
import { useAppStore, can } from '@/store/app'
import { Icon } from '@/ui/Icon'
import { IconButton, Segmented, Surface, cx, panelSpring } from '@/ui/primitives'
import { useIsMobile } from '@/ui/overlay'
import { CameraFeed, DEFAULT_LAYERS, type FeedLayers } from './feed/CameraFeed'
import { CalibrationEditor, type CalStep } from './calibration/CalibrationEditor'
import { CalibrationPanel } from './calibration/CalibrationPanel'
import { CameraInspector, CameraList, LayersMenu, PlaybackBar } from './parts'
import { AddSourceMenu, LocalSourceTile, type LocalSource } from './LocalSources'
import './i18n'

type Layout = 1 | 4 | 9 | 'custom'
const GAP = 10

export { CameraFeed } from './feed/CameraFeed'

export function CamerasWorkspace() {
  const t = useT('cameras')
  const mobile = useIsMobile()
  const cameras = useWorld((s) => s.venue.cameras)
  const now = useWorld((s) => s.t)
  const role = useAppStore((s) => s.user?.role)

  const [layout, setLayout] = useState<Layout>(4)
  const [selected, setSelected] = useState('CAM-02')
  const [analysis, setAnalysis] = useState(true)
  const [layers, setLayers] = useState<FeedLayers>(DEFAULT_LAYERS)
  const [playT, setPlayT] = useState<number | null>(null)
  const [playing, setPlaying] = useState(true)
  const [calibrating, setCalibrating] = useState(false)
  const [draft, setDraft] = useState<Calibration | null>(null)
  const [step, setStep] = useState<CalStep>('polygon')
  const [local, setLocal] = useState<LocalSource[]>([])
  const [fs, setFs] = useState(false)

  // navigation intent from incidents / map: open a camera at a timestamp
  useEffect(() => {
    const intent = useAppStore.getState().consumeIntent()
    if (intent?.cameraId) {
      setSelected(intent.cameraId)
      setLayout(1)
    }
    if (intent?.t !== undefined) {
      setPlayT(Math.max(1, Math.min(intent.t, useWorld.getState().t)))
      setPlaying(false)
    }
  }, [])

  // recorded playback advances at 1 simulated second per second
  useEffect(() => {
    if (playT === null || !playing) return
    const id = window.setInterval(() => {
      setPlayT((p) => {
        if (p === null) return p
        const n = p + 1
        return n >= useWorld.getState().t ? null : n
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [playT === null, playing])

  useEffect(() => {
    const on = () => setFs(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  const camera = cameras.find((c) => c.id === selected) ?? cameras[0]
  const ordered = useMemo(() => [camera, ...cameras.filter((c) => c.id !== camera.id)], [cameras, camera])
  const effLayout: Layout = mobile && layout === 9 ? 4 : layout
  const count = effLayout === 1 ? 1 : effLayout === 4 ? 4 : effLayout === 9 ? 9 : 6
  type Tile = { kind: 'cam'; id: string } | { kind: 'local'; src: LocalSource }
  const tiles: Tile[] = [...ordered.map((c) => ({ kind: 'cam' as const, id: c.id })), ...local.map((src) => ({ kind: 'local' as const, src }))].slice(0, count)

  // fit tiles into the stage at 16:9
  const stageRef = useRef<HTMLDivElement>(null)
  const gridBoxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = gridBoxRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const cols = effLayout === 1 ? 1 : effLayout === 4 ? (mobile ? 1 : 2) : 3
  const rows = effLayout === 1 ? 1 : effLayout === 4 ? (mobile ? 4 : 2) : 3
  const tileW = mobile ? box.w : Math.max(80, Math.min((box.w - GAP * (cols - 1)) / cols, (((box.h - GAP * (rows - 1)) / rows) * 16) / 9))
  const gridW = mobile ? box.w : tileW * cols + GAP * (cols - 1)

  const startCalibration = () => {
    setLayout(1)
    setCalibrating(true)
    setDraft(structuredClone(camera.calibration))
    setStep('polygon')
    setPlayT(null)
  }
  const stopCalibration = () => {
    setCalibrating(false)
    setDraft(null)
  }

  const selectCamera = (id: string) => {
    if (calibrating) stopCalibration()
    setSelected(id)
  }

  const showSide = effLayout === 1 && !mobile
  const canCalibrate = can(role, 'calibrate')

  return (
    <div
      className={cx(
        'absolute inset-0 flex gap-3',
        mobile
          ? 'flex-col overflow-y-auto px-3 pt-[calc(var(--shell-top)+8px)] pb-[calc(var(--shell-bottom)+12px)]'
          : 'pt-[calc(var(--shell-top)+6px)] pr-3 pb-3 pl-[var(--shell-left)]',
      )}
    >
      {/* camera list */}
      {!mobile ? (
        <Surface className={cx('flex shrink-0 flex-col overflow-hidden transition-[width] duration-300', showSide ? 'w-[84px]' : 'w-[270px]')}>
          {!showSide && (
            <div className="px-4 pt-4 pb-2">
              <h1 className="type-section">{t('title')}</h1>
              <p className="type-support mt-0.5 text-text-3">{t('subtitle')}</p>
            </div>
          )}
          <div className={cx('min-h-0 flex-1 overflow-y-auto', showSide ? 'px-2 pt-3' : 'px-2')}>
            <CameraList selected={selected} onSelect={selectCamera} compact={showSide} />
          </div>
          {!showSide && (
            <div className="border-t border-line-1 p-2">
              <AddSourceMenu onAdd={(s) => setLocal((l) => [...l, s])} />
            </div>
          )}
        </Surface>
      ) : (
        <div className="-mx-3 flex shrink-0 gap-2 overflow-x-auto px-3 pb-1">
          {cameras.map((c) => (
            <button
              key={c.id}
              onClick={() => selectCamera(c.id)}
              className={cx(
                'flex h-9 shrink-0 items-center gap-2 rounded-full px-3 text-[12.5px] font-[560]',
                c.id === selected ? 'bg-surface-i text-text-1 shadow-[inset_0_0_0_1px_var(--line-2)]' : 'bg-surface-1 text-text-2',
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: c.status === 'offline' ? 'var(--text-3)' : c.status === 'degraded' ? 'var(--warning)' : 'var(--accent)' }} />
              <span className="type-mono text-[11.5px]">{c.id}</span>
            </button>
          ))}
        </div>
      )}

      {/* stage */}
      <div ref={stageRef} className={cx('flex min-w-0 flex-1 flex-col gap-3', fs && 'bg-bg p-4', mobile && 'flex-none')}>
        <div className="flex flex-wrap items-center gap-2">
          {showSide && <h1 className="type-section mr-1">{t('title')}</h1>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Segmented
              layoutId="cam-layout"
              value={effLayout}
              onChange={(v) => {
                if (calibrating) stopCalibration()
                setLayout(v)
              }}
              options={(mobile ? ([1, 4] as Layout[]) : ([1, 4, 9, 'custom'] as Layout[])).map((v) => ({ value: v, label: t(`layout.${v}`) }))}
            />
            <Segmented
              layoutId="cam-mode"
              value={analysis ? 'a' : 'r'}
              onChange={(v) => setAnalysis(v === 'a')}
              options={[
                { value: 'r', label: t('mode.raw') },
                { value: 'a', label: t('mode.analysis') },
              ]}
            />
            <LayersMenu layers={layers} onChange={setLayers} disabled={!analysis} />
            {!mobile && (
              <IconButton
                icon="expand"
                label={fs ? t('exitFullscreen') : t('fullscreen')}
                onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stageRef.current?.requestFullscreen())}
              />
            )}
          </div>
        </div>

        <div ref={gridBoxRef} className={cx('relative min-h-0', mobile ? 'flex-none' : 'flex flex-1 items-start justify-center')}>
          <LayoutGroup>
            <div
              className="grid"
              style={{
                width: gridW || undefined,
                gap: GAP,
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              }}
            >
              {tiles.map((tile, i) => {
                const big = effLayout === 'custom' && i === 0
                const key = tile.kind === 'cam' ? tile.id : tile.src.id
                return (
                  <motion.div
                    key={key}
                    layout
                    transition={panelSpring}
                    className={cx('group relative min-w-0', big && 'col-span-2 row-span-2')}
                    onClick={() => tile.kind === 'cam' && effLayout !== 1 && selectCamera(tile.id)}
                    onDoubleClick={() => tile.kind === 'cam' && (selectCamera(tile.id), setLayout(1))}
                  >
                    {tile.kind === 'cam' ? (
                      <>
                        <CameraFeed
                          cameraId={tile.id}
                          compact={effLayout === 9 || (effLayout === 'custom' && !big)}
                          t={playT ?? undefined}
                          analysis={analysis && !(calibrating && tile.id === selected)}
                          layers={layers}
                          className={cx(
                            effLayout !== 1 && tile.id === selected && 'ring-2 ring-[color-mix(in_oklab,var(--accent),transparent_40%)] ring-offset-2 ring-offset-[var(--bg)]',
                            effLayout !== 1 && 'cursor-pointer',
                          )}
                        >
                          {calibrating && draft && tile.id === selected && <CalibrationEditor draft={draft} step={step} onChange={setDraft} />}
                        </CameraFeed>
                        {effLayout !== 1 && (
                          <button
                            aria-label={t('focus')}
                            title={t('focus')}
                            onClick={(e) => {
                              e.stopPropagation()
                              selectCamera(tile.id)
                              setLayout(1)
                            }}
                            className="absolute top-1/2 left-1/2 grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[rgb(6_9_12/0.55)] text-white opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover:opacity-100 focus-visible:opacity-100"
                          >
                            <Icon name="expand" size={17} />
                          </button>
                        )}
                      </>
                    ) : (
                      <LocalSourceTile source={tile.src} onRemove={() => setLocal((l) => l.filter((x) => x.id !== tile.src.id))} />
                    )}
                  </motion.div>
                )
              })}
            </div>
          </LayoutGroup>
        </div>

        {!calibrating && (
          <PlaybackBar
            playT={playT}
            playing={playing}
            onSeek={(tt) => {
              setPlayT(tt >= now ? null : Math.max(1, tt))
            }}
            onLive={() => setPlayT(null)}
            onPlayPause={() => setPlaying((p) => !p)}
          />
        )}
      </div>

      {/* inspector / calibration */}
      <AnimatePresence initial={false}>
        {(showSide || (mobile && effLayout === 1)) && (
          <motion.div
            key="side"
            initial={mobile ? { opacity: 0 } : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={mobile ? { opacity: 0 } : { opacity: 0, x: 24 }}
            transition={panelSpring}
            className={cx(mobile ? 'w-full' : 'w-[330px] shrink-0')}
          >
            <Surface className={cx('h-full overflow-hidden', mobile && 'h-auto')}>
              {calibrating && draft ? (
                <CalibrationPanel
                  camera={camera}
                  draft={draft}
                  onDraft={setDraft}
                  step={step}
                  onStep={setStep}
                  canEdit={canCalibrate}
                  onSave={(c) => {
                    useWorld.getState().setCalibration(camera.id, c)
                    stopCalibration()
                  }}
                  onCancel={stopCalibration}
                />
              ) : (
                <CameraInspector camera={camera} playT={playT} onCalibrate={startCalibration} />
              )}
            </Surface>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
