/**
 * Background skyline: the town the reactor powers. Grows with the stage (memoized per stage);
 * windows light up in buckets as energy approaches the demand. Purely decorative.
 */
import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { CITY_H, CITY_W, LIGHT_BUCKETS, PYLONS, buildCity, litBuckets, type LayerGeometry } from './city';

export type CityMood = 'normal' | 'dark' | 'victory' | 'idle';

interface CityProps {
  stage: number;
  /** 0..1 light level (energy / demand; 1 once secured). */
  light: number;
  mood?: CityMood;
}

const PYLON_H = 58;
const GROUND = CITY_H;

function Layer({ g, lit, name }: { g: LayerGeometry; lit: number; name: string }) {
  return (
    <g className={`city-${name}`}>
      <path className="cb-body" d={g.body} />
      {g.windows.map((d, k) => (d ? <path key={k} className={`cb-win ${k < lit ? 'on' : ''}`} d={d} /> : null))}
      {(g.fresh || g.freshWindows.some(Boolean)) && (
        <g className="cb-fresh">
          <path className="cb-body" d={g.fresh} />
          {g.freshWindows.map((d, k) => (d ? <path key={k} className={`cb-win ${k < lit ? 'on' : ''}`} d={d} /> : null))}
        </g>
      )}
    </g>
  );
}

/** Power plant (cooling towers + reactor dome) and power lines: static per render. */
const Plant = memo(function Plant() {
  const cx = CITY_W / 2;
  const tower = (x: number, h: number, w: number) =>
    `M${x - w / 2} ${GROUND}C${x - w * 0.28} ${GROUND - h * 0.55} ${x - w * 0.28} ${GROUND - h * 0.7} ${x - w * 0.36} ${GROUND - h}` +
    `H${x + w * 0.36}C${x + w * 0.28} ${GROUND - h * 0.7} ${x + w * 0.28} ${GROUND - h * 0.55} ${x + w / 2} ${GROUND}z`;
  const pylonsL = [cx - 70, ...PYLONS.filter((p) => p < cx)];
  const pylonsR = [cx + 70, ...PYLONS.filter((p) => p > cx)];
  const line = (xs: number[], dy: number) =>
    xs
      .slice(1)
      .map((x, i) => {
        const x0 = xs[i];
        const y = GROUND - PYLON_H + dy;
        return `M${x0} ${y}Q${(x0 + x) / 2} ${y + 14} ${x} ${y}`;
      })
      .join('');
  return (
    <g className="city-plant">
      {[...pylonsL.slice(1), ...pylonsR.slice(1)].map((x) => (
        <path
          key={x}
          className="cb-pylon"
          d={`M${x - 7} ${GROUND}L${x} ${GROUND - PYLON_H}L${x + 7} ${GROUND}M${x - 9} ${GROUND - PYLON_H + 6}H${x + 9}M${x - 4} ${GROUND - 22}H${x + 4}`}
        />
      ))}
      <path className="cb-line" d={line(pylonsL, 6) + line(pylonsR, 6)} />
      <path className="cb-line cb-flow" d={line(pylonsL, 6) + line(pylonsR, 6)} />
      <path className="cb-plant" d={tower(cx - 38, 62, 44) + tower(cx + 30, 54, 38)} />
      <path className="cb-plant" d={`M${cx - 70} ${GROUND}V${GROUND - 16}H${cx + 70}V${GROUND}z M${cx - 2} ${GROUND - 16}a20 20 0 0 1 40 0z`} />
      <circle className="cb-core" cx={cx + 18} cy={GROUND - 20} r="4" />
      <g className="cb-steam">
        <circle cx={cx - 38} cy={GROUND - 70} r="10" />
        <circle cx={cx - 32} cy={GROUND - 84} r="13" />
        <circle cx={cx + 30} cy={GROUND - 62} r="9" />
        <circle cx={cx + 36} cy={GROUND - 76} r="12" />
      </g>
    </g>
  );
});

const NARROW = '(max-width: 820px)';

/** Narrow screens show the middle of the skyline (where the town starts) instead of a scaled-down whole. */
function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(NARROW).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(NARROW);
    if (!mq) return;
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return !!narrow;
}

export function City({ stage, light, mood = 'normal' }: CityProps) {
  const narrow = useNarrow();
  const geo = useMemo(() => buildCity(stage), [stage]);
  const level = mood === 'dark' ? 0 : mood === 'victory' ? 1 : light;
  const lit = litBuckets(level);
  const style = { '--glow': (lit / LIGHT_BUCKETS).toFixed(2) } as CSSProperties;
  return (
    <div className={`city mood-${mood}`} style={style} aria-hidden="true" data-stage={geo.stage} data-lit={lit}>
      <div className="city-glow" />
      <svg viewBox={narrow ? `${CITY_W / 2 - 520} 0 1040 ${CITY_H}` : `0 0 ${CITY_W} ${CITY_H}`} preserveAspectRatio="xMidYMax slice">
        <rect className="cb-ground" x={-CITY_W} y={CITY_H - 1} width={CITY_W * 3} height={CITY_H} />
        <Layer g={geo.back} lit={lit} name="back" />
        <Plant />
        <Layer g={geo.front} lit={lit} name="front" />
        {geo.back.beacons.map((b, i) => (
          <circle key={i} className="cb-beacon" cx={b.x} cy={b.y} r="1.6" style={{ animationDelay: `${(i % 5) * 0.37}s` }} />
        ))}
      </svg>
    </div>
  );
}
