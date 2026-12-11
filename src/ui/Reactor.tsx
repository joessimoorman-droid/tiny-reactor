/** The animated reactor core: pure SVG + CSS, driven by intensity (0..1) and per-tick pulses. */
import type { CSSProperties } from 'react';
import { CORES, type Slots } from '../game';

export type BurstKind = 'capacitor' | 'echo' | 'crit' | 'secured';

export interface Burst {
  id: number;
  kind: BurstKind;
}

interface ReactorProps {
  intensity: number;
  slots: Slots;
  /** Changes every tick; remounts the pulse ring so its animation restarts. */
  pulse: number;
  bursts?: Burst[];
  mood?: 'normal' | 'secured' | 'paused' | 'collapse' | 'victory' | 'idle';
  className?: string;
}

const TICKS = Array.from({ length: 48 }, (_, i) => i);

export function Reactor({ intensity, slots, pulse, bursts = [], mood = 'normal', className = '' }: ReactorProps) {
  const i = Math.round(intensity * 20) / 20; // quantised so spin speeds change in calm steps
  const style = {
    '--i': i,
    '--halo': `hsl(${188 + 92 * i} 100% ${62 + 10 * i}%)`,
    '--spin': `${36 - 28 * i}s`,
  } as CSSProperties;
  const coreR = 13 + 15 * i;
  return (
    <div className={`reactor mood-${mood} ${className}`} style={style}>
      <svg viewBox="-100 -100 200 200" role="img" aria-label="Reactor core">
        <defs>
          <radialGradient id="rc-core">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#d9fbff" />
            <stop offset="70%" style={{ stopColor: 'var(--halo)' }} />
            <stop offset="100%" style={{ stopColor: 'var(--halo)', stopOpacity: 0 }} />
          </radialGradient>
          <radialGradient id="rc-field">
            <stop offset="0%" style={{ stopColor: 'var(--halo)', stopOpacity: 0.55 }} />
            <stop offset="60%" style={{ stopColor: 'var(--halo)', stopOpacity: 0.12 }} />
            <stop offset="100%" style={{ stopColor: 'var(--halo)', stopOpacity: 0 }} />
          </radialGradient>
          <filter id="rc-glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        <circle r="95" className="rc-housing" />
        <g className="rc-spin rc-spin-slow">
          {TICKS.map((t) => (
            <line
              key={t}
              x1="0"
              y1={t % 4 === 0 ? -92 : -90}
              x2="0"
              y2="-86"
              transform={`rotate(${t * 7.5})`}
              className={t % 4 === 0 ? 'rc-tick major' : 'rc-tick'}
            />
          ))}
        </g>

        {slots.map((m, idx) => {
          const a = (idx / slots.length) * Math.PI * 2 - Math.PI / 2;
          return (
            <g key={idx} transform={`translate(${Math.cos(a) * 76} ${Math.sin(a) * 76})`}>
              <circle r="7" className="rc-node-ring" />
              <circle r={m ? 3.4 + 0.45 * m.level : 4} className={`rc-node ${m ? `on c-${CORES[m.id].category}` : ''}`} />
            </g>
          );
        })}

        <circle r="64" className="rc-ring rc-ring-a rc-spin rc-spin-rev" />
        <circle r="54" className="rc-ring rc-ring-b rc-spin" />
        <circle r="60" fill="url(#rc-field)" className="rc-field" />

        <circle key={`p${pulse}`} r={coreR} className="rc-pulse" />
        {bursts.map((b) => (
          <g key={b.id} className={`rc-burst rc-burst-${b.kind}`}>
            <circle r={coreR + 4} />
            {b.kind === 'echo' && <circle r={coreR + 4} className="rc-echo-2" />}
            {b.kind === 'crit' &&
              [0, 45, 90, 135, 180, 225, 270, 315].map((d) => (
                <line key={d} x1="0" y1={-coreR - 6} x2="0" y2={-coreR - 26} transform={`rotate(${d})`} />
              ))}
          </g>
        ))}

        <g className="rc-core-group">
          <circle r={coreR + 10} fill="url(#rc-core)" filter="url(#rc-glow)" className="rc-core-glow" />
          <circle r={coreR} fill="url(#rc-core)" className="rc-core" />
        </g>
      </svg>
    </div>
  );
}
