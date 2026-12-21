/**
 * User-added local sources (video file, webcam). View only: in simulation
 * mode there is no CV backend, so these tiles never show analysis values.
 */
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/i18n'
import { useAppStore } from '@/store/app'
import { Icon, type IconName } from '@/ui/Icon'
import { Button, cx } from '@/ui/primitives'
import { Popover } from '@/ui/overlay'

export interface LocalSource {
  id: string
  kind: 'file' | 'webcam'
  label: string
  url?: string
  stream?: MediaStream
}

export function AddSourceMenu({ onAdd }: { onAdd: (s: LocalSource) => void }) {
  const t = useT('cameras')
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ref = useRef<HTMLButtonElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const logAudit = useAppStore((s) => s.logAudit)

  const addWebcam = async () => {
    setErr(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      onAdd({ id: `LOCAL-${Date.now()}`, kind: 'webcam', label: t('src.webcam'), stream })
      logAudit('source.webcam', 'local', 'view-only')
      setOpen(false)
    } catch {
      setErr(t('webcamDenied'))
    }
  }

  const item = (icon: IconName, title: string, body: string, onClick?: () => void, disabled?: boolean) => (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-start gap-3 rounded-[16px] px-3 py-2.5 text-left hover:bg-surface-i disabled:cursor-not-allowed disabled:hover:bg-transparent"
    >
      <span className={cx('mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-[11px] bg-surface-2', disabled ? 'text-text-3' : 'text-text-2')}>
        <Icon name={icon} size={16} />
      </span>
      <span className="min-w-0">
        <span className={cx('flex items-center gap-2 text-[13.5px] font-[560]', disabled ? 'text-text-3' : 'text-text-1')}>
          {title}
          {disabled && <span className="rounded-full bg-surface-i px-2 py-px text-[10.5px] font-[600] tracking-[0.04em] text-text-3 uppercase">{t('unavailable')}</span>}
        </span>
        <span className="mt-0.5 block text-[12px] leading-[1.45] text-text-3">{body}</span>
      </span>
    </button>
  )

  return (
    <>
      <Button ref={ref} variant="ghost" icon="plus" onClick={() => setOpen((v) => !v)} className="w-full justify-start">
        {t('addSource')}
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (!f) return
          onAdd({ id: `LOCAL-${Date.now()}`, kind: 'file', label: f.name, url: URL.createObjectURL(f) })
          logAudit('source.file', f.name, 'view-only')
          setOpen(false)
          e.target.value = ''
        }}
      />
      <Popover open={open} onClose={() => setOpen(false)} anchor={ref} align="start" side="right" width={330}>
        <div className="space-y-0.5 p-2">
          {item('upload', t('src.file'), t('src.fileBody'), () => fileRef.current?.click())}
          {item('cameras', t('src.webcam'), t('src.webcamBody'), addWebcam)}
          {item('globe', t('src.rtsp'), t('src.rtspBody'), undefined, true)}
          {err && <div className="px-3 pt-1 pb-2 text-[12px] text-warning">{err}</div>}
        </div>
      </Popover>
    </>
  )
}

export function LocalSourceTile({ source, onRemove, className }: { source: LocalSource; onRemove: () => void; className?: string }) {
  const t = useT('cameras')
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (source.stream) v.srcObject = source.stream
    return () => {
      if (source.stream) source.stream.getTracks().forEach((tr) => tr.stop())
    }
  }, [source.stream])
  return (
    <div className={cx('squircle relative aspect-video overflow-hidden rounded-[var(--radius-video)] bg-black', className)}>
      <video ref={ref} src={source.url} autoPlay muted loop playsInline controls={source.kind === 'file'} className="h-full w-full object-contain" />
      <div className="pointer-events-none absolute inset-x-3 top-3 flex items-center justify-between gap-2 text-white">
        <span className="inline-flex h-[22px] max-w-[60%] items-center gap-1.5 truncate rounded-full bg-[rgb(6_9_12/0.6)] px-2 text-[11px] backdrop-blur-md">
          <span className="type-mono">{t('localSource')}</span>
          <span className="truncate text-white/70">{source.label}</span>
        </span>
        <span className="inline-flex h-[22px] items-center rounded-full bg-[rgb(6_9_12/0.6)] px-2 text-[10.5px] font-[600] text-white/80 backdrop-blur-md">{t('rawOnly')}</span>
      </div>
      <button
        onClick={onRemove}
        aria-label={t('remove')}
        className="absolute right-3 bottom-3 grid h-8 w-8 place-items-center rounded-full bg-[rgb(6_9_12/0.6)] text-white/80 backdrop-blur-md hover:text-white"
      >
        <Icon name="close" size={15} />
      </button>
    </div>
  )
}
