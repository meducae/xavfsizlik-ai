/**
 * VOQEA custom icon set. 24×24 grid, 1.6px rounded strokes, currentColor.
 * Add icons here rather than pulling in a generic icon library.
 */
import type { SVGProps } from 'react'

const paths = {
  command: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 3.8v3.4M12 16.8v3.4M3.8 12h3.4M16.8 12h3.4" />
    </>
  ),
  cameras: (
    <>
      <rect x="3.5" y="6.5" width="12.5" height="11" rx="3.2" />
      <path d="m16 10.6 3.6-2.3c.4-.25.9.04.9.5v6.4c0 .46-.5.75-.9.5L16 13.4" />
    </>
  ),
  forecast: (
    <>
      <path d="M3.8 16.5c2.6 0 3.4-6 6-6s2.7 3.5 4.7 3.5" />
      <path d="M14.5 14c2.2 0 2.9-5.2 5.7-7.4" strokeDasharray="1.8 2.2" />
      <path d="M3.8 20.2h16.4" />
    </>
  ),
  twin: (
    <>
      <path d="M12 3.6 19.6 8v8L12 20.4 4.4 16V8z" />
      <path d="M4.4 8 12 12.4 19.6 8M12 12.4v8" />
    </>
  ),
  incidents: (
    <>
      <path d="M5.5 4.5h13a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V6a1.5 1.5 0 0 1 1.5-1.5Z" />
      <path d="M8 9h8M8 12.5h5M8 16h3" />
    </>
  ),
  analytics: (
    <>
      <path d="M4.5 19.5V10M9.5 19.5V5M14.5 19.5v-7M19.5 19.5V8" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9" />
      <circle cx="15" cy="7.5" r="2.2" />
      <circle cx="9" cy="16.5" r="2.2" />
    </>
  ),
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.3" />
      <path d="m15.5 15.5 4.3 4.3" />
    </>
  ),
  bell: (
    <>
      <path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z" />
      <path d="M10.3 20.2a1.9 1.9 0 0 0 3.4 0" />
    </>
  ),
  pin: (
    <>
      <path d="M12 20.5s-6.3-5.6-6.3-10.3a6.3 6.3 0 0 1 12.6 0c0 4.7-6.3 10.3-6.3 10.3Z" />
      <circle cx="12" cy="10.2" r="2.2" />
    </>
  ),
  pulse: <path d="M3.5 12.5h3.8l2.2-5 4 10 2.3-5h4.7" />,
  play: <path d="M8 5.8v12.4c0 .6.66.97 1.17.65l9.6-6.2a.77.77 0 0 0 0-1.3l-9.6-6.2A.77.77 0 0 0 8 5.8Z" />,
  pause: (
    <>
      <rect x="6.8" y="5.5" width="3.4" height="13" rx="1.2" />
      <rect x="13.8" y="5.5" width="3.4" height="13" rx="1.2" />
    </>
  ),
  reset: (
    <>
      <path d="M5.2 12a6.8 6.8 0 1 0 2-4.8" />
      <path d="M5 4.6v3.6h3.6" />
    </>
  ),
  close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  chevronRight: <path d="m9.5 6 6 6-6 6" />,
  chevronDown: <path d="m6 9.5 6 6 6-6" />,
  layers: (
    <>
      <path d="m12 4.5 8 4.2-8 4.3-8-4.3z" />
      <path d="m4 12.6 8 4.3 8-4.3M4 16.4l8 4.3 8-4.3" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="3.8" />
      <path d="M12 3.5v1.8M12 18.7v1.8M3.5 12h1.8M18.7 12h1.8M6 6l1.3 1.3M16.7 16.7 18 18M6 18l1.3-1.3M16.7 7.3 18 6" />
    </>
  ),
  moon: <path d="M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7Z" />,
  user: (
    <>
      <circle cx="12" cy="8.6" r="3.6" />
      <path d="M5 19.5c.9-3.4 3.7-5.2 7-5.2s6.1 1.8 7 5.2" />
    </>
  ),
  check: <path d="m5.5 12.5 4.2 4.2 8.8-9.2" />,
  alert: (
    <>
      <path d="M10.7 4.8a1.5 1.5 0 0 1 2.6 0l7.1 12.6a1.5 1.5 0 0 1-1.3 2.2H4.9a1.5 1.5 0 0 1-1.3-2.2z" />
      <path d="M12 10v3.6M12 16.6v.1" />
    </>
  ),
  flow: (
    <>
      <path d="M4 8h11.5M12.5 4.8 15.7 8l-3.2 3.2" />
      <path d="M20 16H8.5M11.5 12.8 8.3 16l3.2 3.2" />
    </>
  ),
  expand: <path d="M14.5 4.5h5v5M9.5 19.5h-5v-5M19.5 4.5l-6 6M4.5 19.5l6-6" />,
  grid: (
    <>
      <rect x="4" y="4" width="6.8" height="6.8" rx="2" />
      <rect x="13.2" y="4" width="6.8" height="6.8" rx="2" />
      <rect x="4" y="13.2" width="6.8" height="6.8" rx="2" />
      <rect x="13.2" y="13.2" width="6.8" height="6.8" rx="2" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15.5V4.8M7.8 8.8 12 4.6l4.2 4.2" />
      <path d="M4.5 14.5v3.2a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-3.2" />
    </>
  ),
  shield: <path d="M12 3.8 18.8 6.5v5.2c0 4.2-2.9 7.3-6.8 8.5-3.9-1.2-6.8-4.3-6.8-8.5V6.5z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M3.8 12h16.4M12 3.8c2.3 2.2 3.4 5 3.4 8.2s-1.1 6-3.4 8.2c-2.3-2.2-3.4-5-3.4-8.2s1.1-6 3.4-8.2Z" />
    </>
  ),
  download: (
    <>
      <path d="M12 4.5v10.7M7.8 11 12 15.2l4.2-4.2" />
      <path d="M4.5 15.5v2.2a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-2.2" />
    </>
  ),
  eye: (
    <>
      <path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6Z" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M3 12s3.3-6 9-6c1.6 0 3 .5 4.2 1.2M21 12s-3.3 6-9 6c-1.6 0-3-.5-4.2-1.2" />
      <path d="m4.5 19.5 15-15" />
    </>
  ),
  pen: <path d="m14.8 5.2 4 4L9 19H5v-4z" />,
  line: (
    <>
      <path d="M5 17.5 19 6.5" />
      <circle cx="5" cy="17.5" r="1.7" />
      <circle cx="19" cy="6.5" r="1.7" />
    </>
  ),
  ruler: (
    <>
      <rect x="3.2" y="8.2" width="17.6" height="7.6" rx="2" />
      <path d="M7 8.2v3M10.5 8.2v4.2M14 8.2v3M17.5 8.2v4.2" />
    </>
  ),
  minus: <path d="M6 12h12" />,
  plus: <path d="M12 6v12M6 12h12" />,
  menu: <path d="M4.5 8h15M4.5 16h15" />,
  logout: (
    <>
      <path d="M14 4.8H7.3a1.8 1.8 0 0 0-1.8 1.8v10.8a1.8 1.8 0 0 0 1.8 1.8H14" />
      <path d="M10.5 12h9.5M16.8 8.8 20 12l-3.2 3.2" />
    </>
  ),
  split: (
    <>
      <rect x="3.8" y="5" width="16.4" height="14" rx="3.2" />
      <path d="M12 5v14" strokeDasharray="2 2" />
    </>
  ),
  cpu: (
    <>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2.6" />
      <path d="M9.5 3.8v2.7M14.5 3.8v2.7M9.5 17.5v2.7M14.5 17.5v2.7M3.8 9.5h2.7M3.8 14.5h2.7M17.5 9.5h2.7M17.5 14.5h2.7" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7.8" />
      <circle cx="12" cy="12" r="3.2" />
    </>
  ),
  arrowUp: <path d="M12 19.5v-15M6.5 10 12 4.5 17.5 10" />,
  more: (
    <>
      <circle cx="6" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="18" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <path d="m14.8 9.2-1.7 3.9-3.9 1.7 1.7-3.9z" />
    </>
  ),
  zone: (
    <path d="M6.5 5.5 17 4.8l2.6 8.2-5 6.4-8.8-1.6-1.6-6.8z" />
  ),
} as const

export type IconName = keyof typeof paths

export function Icon({ name, size = 20, strokeWidth = 1.6, ...rest }: { name: IconName; size?: number; strokeWidth?: number } & SVGProps<SVGSVGElement>) {
  const filled = name === 'play' || name === 'pause'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {paths[name]}
    </svg>
  )
}
