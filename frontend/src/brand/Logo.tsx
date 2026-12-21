/**
 * VOQEA AI identity. The mark mirrors `logo.svg` but follows the theme:
 * observed stroke uses the primary text colour, prediction uses the accent.
 */
import { motion, useReducedMotion } from 'motion/react'

export function LogoMark({ size = 32, animated = false, className }: { size?: number; animated?: boolean; className?: string }) {
  const reduce = useReducedMotion()
  const draw = animated && !reduce
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" className={className} aria-label="VOQEA AI" role="img">
      <path d="M9.5 40.5a24 24 0 0 1 45 -17" stroke="var(--accent)" strokeOpacity=".28" strokeWidth="2.2" strokeLinecap="round" />
      <motion.path
        d="M14 16 L31.5 47"
        stroke="var(--text-1)"
        strokeWidth="5.2"
        strokeLinecap="round"
        initial={draw ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.path
        d="M31.5 47 L39.2 33.4"
        stroke="var(--accent)"
        strokeWidth="5.2"
        strokeLinecap="round"
        initial={draw ? { pathLength: 0 } : false}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.4, delay: draw ? 0.55 : 0, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.circle cx="43.4" cy="26" r="2.3" fill="var(--accent)" fillOpacity=".75" initial={draw ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ delay: draw ? 0.85 : 0 }} />
      <motion.circle cx="46.6" cy="20.4" r="1.7" fill="var(--accent)" fillOpacity=".5" initial={draw ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ delay: draw ? 0.95 : 0 }} />
      <circle cx="14" cy="16" r="5.2" fill="var(--text-1)" />
      <circle cx="31.5" cy="47" r="5.6" fill="var(--accent)" />
      <motion.circle
        cx="51"
        cy="12.6"
        r="4.6"
        stroke="var(--accent)"
        strokeWidth="2.6"
        initial={draw ? { scale: 0.4, opacity: 0 } : false}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ delay: draw ? 1.05 : 0, type: 'spring', stiffness: 380, damping: 22 }}
        style={{ transformOrigin: '51px 12.6px' }}
      />
    </svg>
  )
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={className} style={{ fontFamily: 'var(--font-display)', fontWeight: 600, letterSpacing: '-0.02em' }}>
      VOQEA<span style={{ color: 'var(--accent)', fontWeight: 500, marginLeft: '0.28em' }}>AI</span>
    </span>
  )
}

export function Logo({ size = 32, animated, withWordmark = true, className }: { size?: number; animated?: boolean; withWordmark?: boolean; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ''}`}>
      <LogoMark size={size} animated={animated} />
      {withWordmark && <Wordmark className="text-[17px] text-text-1" />}
    </span>
  )
}
