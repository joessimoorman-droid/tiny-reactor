/** SVG icons keyed by `MODULES[id].icon`, plus a few UI glyphs. Stroke icons on a 24×24 grid. */
import type { ReactNode } from 'react';

const PATHS: Record<string, ReactNode> = {
  bolt: <path d="M13.5 2.5 5 13.5h6l-1.5 8 8.5-11h-6z" />,
  wave: (
    <>
      <path d="M2.5 9c2.4-3 4.4-3 6.3 0s3.9 3 6.4 0 4.4-3 6.3 0" />
      <path d="M2.5 15c2.4-3 4.4-3 6.3 0s3.9 3 6.4 0 4.4-3 6.3 0" />
    </>
  ),
  battery: (
    <>
      <rect x="3" y="7" width="16" height="10" rx="2" />
      <path d="M21 10.5v3" />
      <path d="M6.5 10v4M9.5 10v4M12.5 10v4" />
    </>
  ),
  recycle: (
    <>
      <path d="M7 19H4.5l3.6-6.2" />
      <path d="m5.8 11.4 2.3 1.4.1-2.7" />
      <path d="M12 4l3.4 5.9" />
      <path d="M13 3.6 12 4l-2.2 4" />
      <path d="M17.2 11.6 20.4 17l-1 2H11" />
      <path d="m12.9 21-1.9-2 1.9-2" />
      <path d="m16.9 9.2-1.5.7-1.5-.8" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1" />
      <circle cx="12" cy="12" r="6.5" />
    </>
  ),
  gauge: (
    <>
      <path d="M3.5 16.5a8.5 8.5 0 1 1 17 0" />
      <path d="m12 16.5 5-6" />
      <circle cx="12" cy="16.5" r="1.4" />
      <path d="M6 12.2l1.2.8M12 7.5V9M18 12.2l-1.2.8" />
    </>
  ),
  amp: (
    <>
      <path d="M4 18 12 4l8 14z" />
      <path d="M12 9.5v5M9.5 12h5" />
    </>
  ),
  capacitor: (
    <>
      <path d="M2.5 12h6.5M15 12h6.5" />
      <path d="M9 5.5v13M15 5.5v13" />
      <path d="M5 7.5h2M6 6.5v2" />
    </>
  ),
  rocket: (
    <>
      <path d="M4 12h9M6 8h7M6 16h7" />
      <path d="M13 6.5 20 12l-7 5.5z" />
    </>
  ),
  resonance: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4" />
      <path d="M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" />
    </>
  ),
  twin: (
    <>
      <circle cx="8.5" cy="12" r="5" />
      <circle cx="15.5" cy="12" r="5" />
    </>
  ),
  crit: (
    <>
      <path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5" />
      <path d="m12 8.5 1.2 2.3 2.3 1.2-2.3 1.2L12 15.5l-1.2-2.3L8.5 12l2.3-1.2z" />
      <path d="m5.6 5.6 2 2M16.4 16.4l2 2M5.6 18.4l2-2M16.4 7.6l2-2" />
    </>
  ),
  echo: (
    <>
      <path d="M4 7v10" />
      <path d="M8.5 5v14" opacity="0.8" />
      <path d="M13 7v10" opacity="0.6" />
      <path d="M17.5 9v6" opacity="0.45" />
      <path d="M21 11v2" opacity="0.3" />
    </>
  ),
  singularity: (
    <>
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
      <path d="M12 3.5c4.7 0 8.5 3.8 8.5 8.5" />
      <path d="M12 20.5c-4.7 0-8.5-3.8-8.5-8.5" />
      <path d="M12 7c2.8 0 5 2.2 5 5" />
      <path d="M12 17c-2.8 0-5-2.2-5-5" />
    </>
  ),
  thorium: (
    <>
      <path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z" />
      <path d="M8.5 9h7M12 9v7.5" />
    </>
  ),
  rods: (
    <>
      <path d="M4 4h16" />
      <path d="M7 4v9M12 4v14M17 4v9" />
      <circle cx="7" cy="15.5" r="1.6" />
      <circle cx="17" cy="15.5" r="1.6" />
      <path d="M12 18v2.5" />
    </>
  ),
  surge: (
    <>
      <path d="M2.5 14h3l2-5 3 10 3-14 3 9h5" />
    </>
  ),
  flux: (
    <>
      <path d="M4 18c3-1 4-4 4-6s1-5 4-6" />
      <path d="M10 18c3-1 4-4 4-6s1-5 4-6" />
      <path d="m16 4.5 2 1.5-1.3 2.2" />
      <path d="M3 18h3" opacity="0.6" />
    </>
  ),
  cavity: (
    <>
      <ellipse cx="12" cy="12" rx="9" ry="5.5" />
      <ellipse cx="12" cy="12" rx="5" ry="2.8" />
      <circle cx="12" cy="12" r="0.9" fill="currentColor" />
    </>
  ),
  substation: (
    <>
      <path d="M12 3v18" />
      <path d="M6 21 12 3l6 18" />
      <path d="M4 7h16M6 12h12" />
    </>
  ),
  smartgrid: (
    <>
      <circle cx="5" cy="6" r="2" />
      <circle cx="19" cy="6" r="2" />
      <circle cx="12" cy="12" r="2.4" />
      <circle cx="5" cy="18" r="2" />
      <circle cx="19" cy="18" r="2" />
      <path d="m6.7 7.2 3.4 3.3M17.3 7.2l-3.4 3.3M6.7 16.8l3.4-3.3M17.3 16.8l-3.4-3.3" />
    </>
  ),
  coil: (
    <>
      <path d="M3 12h2.5" />
      <path d="M5.5 12c0-4 3-4 3 0s3 4 3 0 3-4 3 0 3 4 3 0" />
      <path d="M18.5 12H21" />
      <path d="M8 5.5h.01M16 18.5h.01M18 5h.01" strokeWidth="2.6" />
    </>
  ),
  lens: (
    <>
      <path d="M12 3c3 3 3 15 0 18-3-3-3-15 0-18z" />
      <path d="M2.5 12h6M15.5 12H21" />
      <path d="m17.5 9 3.5-2M17.5 15l3.5 2" />
    </>
  ),
  chain: (
    <>
      <rect x="2.8" y="9" width="9" height="6" rx="3" transform="rotate(-30 7.3 12)" />
      <rect x="12.2" y="9" width="9" height="6" rx="3" transform="rotate(-30 16.7 12)" />
    </>
  ),
  luck: (
    <>
      <path d="M12 3.5 14.4 9l5.6.4-4.3 3.7 1.4 5.6L12 15.6l-5.1 3.1 1.4-5.6L4 9.4 9.6 9z" />
    </>
  ),
  cards: (
    <>
      <rect x="3" y="6" width="8" height="12" rx="1.6" />
      <rect x="13" y="6" width="8" height="12" rx="1.6" />
      <path d="M7 3.5h10" opacity="0.6" />
    </>
  ),
  upgrade: (
    <>
      <path d="m6 11 6-6 6 6" />
      <path d="m6 18 6-6 6 6" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L11.5 6.8" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
    </>
  ),
  slot: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" strokeDasharray="3 2.4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </>
  ),
  // Category glyphs
  'cat-fission': (
    <>
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <ellipse cx="12" cy="12" rx="9" ry="3.6" />
      <ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)" />
    </>
  ),
  'cat-control': (
    <>
      <path d="M6 4v16M12 4v16M18 4v16" />
      <rect x="4" y="13" width="4" height="3" rx="1" fill="currentColor" />
      <rect x="10" y="7" width="4" height="3" rx="1" fill="currentColor" />
      <rect x="16" y="11" width="4" height="3" rx="1" fill="currentColor" />
    </>
  ),
  'cat-pulse': <path d="M2.5 12h4l2-6 3.5 12 2.5-8 1.5 2h5.5" />,
  'cat-grid': (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
    </>
  ),
  'cat-exotic': (
    <>
      <path d="M12 2.5c.8 5 2.5 6.7 7.5 7.5-5 .8-6.7 2.5-7.5 7.5-.8-5-2.5-6.7-7.5-7.5 5-.8 6.7-2.5 7.5-7.5z" />
      <path d="M19 16.5v4M17 18.5h4" />
    </>
  ),
  // UI glyphs
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </>
  ),
  perk: <path d="M12 2.5 21.5 12 12 21.5 2.5 12z" />,
  pause: (
    <>
      <path d="M8.5 5.5v13M15.5 5.5v13" />
    </>
  ),
  play: <path d="M7.5 5v14L19 12z" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  home: (
    <>
      <path d="M4 11 12 4l8 7" />
      <path d="M6.5 9.5V20h11V9.5" />
    </>
  ),
  reroll: (
    <>
      <path d="M19.5 9A8 8 0 0 0 5 7.5" />
      <path d="M4.5 3.5v4h4" />
      <path d="M4.5 15A8 8 0 0 0 19 16.5" />
      <path d="M19.5 20.5v-4h-4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
};

export function Icon({ name, size = 24, className }: { name: string; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name] ?? <circle cx="12" cy="12" r="6" />}
    </svg>
  );
}
