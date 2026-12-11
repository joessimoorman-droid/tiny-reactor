/**
 * Deterministic skyline layout for the background town/city. Pure: `buildCity(stage)` always
 * returns the same geometry for the same stage, and the city only grows from one stage to the next
 * (buildings never disappear; heights never shrink). Geometry is emitted as a few SVG path strings
 * (silhouettes + windows split into light buckets) so the DOM stays tiny.
 */
import { createRng } from '../game';

export const CITY_W = 1600;
export const CITY_H = 600;
/** Windows are split into this many buckets; bucket k lights up once the light level exceeds k. */
export const LIGHT_BUCKETS = 10;

/** Reserved for the power plant in the middle of the skyline (front row keeps a wider yard clear). */
const PLANT_X0 = 700;
const PLANT_X1 = 900;
const YARD_X0 = 530;
const YARD_X1 = 1070;

interface Lot {
  x: number;
  w: number;
  /** Stage the building first appears. */
  appear: number;
  /** 0..1: how tall it can get (higher downtown). */
  pot: number;
  /** Per-lot random for details. */
  r: number;
  layer: 'front' | 'back';
}

export interface Building {
  x: number;
  w: number;
  h: number;
  kind: 'house' | 'block' | 'tower';
  layer: 'front' | 'back';
  /** True when the building appeared at this stage (rise animation). */
  fresh: boolean;
  antenna: boolean;
}

export interface LayerGeometry {
  /** Silhouettes of buildings that already stood before this stage. */
  body: string;
  /** Silhouettes of buildings new this stage. */
  fresh: string;
  /** Window paths per light bucket (old buildings, then new ones). */
  windows: string[];
  freshWindows: string[];
  /** Aerial warning lights on towers. */
  beacons: { x: number; y: number }[];
}

export interface CityGeometry {
  stage: number;
  buildings: Building[];
  back: LayerGeometry;
  front: LayerGeometry;
  windowCount: number;
}

function makeLots(layer: 'front' | 'back', seed: number, minW: number, maxW: number, gap: number): Lot[] {
  const rng = createRng(seed);
  const lots: Lot[] = [];
  let x = 6 + rng.next() * 10;
  while (x < CITY_W - 10) {
    const w = Math.round(minW + rng.next() * (maxW - minW));
    const end = x + w;
    const [r0, r1] = layer === 'front' ? [YARD_X0, YARD_X1] : [PLANT_X0, PLANT_X1];
    if (!(end > r0 && x < r1)) {
      const center = x + w / 2;
      const d = Math.abs(center - CITY_W / 2) / (CITY_W / 2);
      lots.push({ x: Math.round(x), w, appear: 0, pot: Math.min(1, (1 - d) * 0.75 + rng.next() * 0.35), r: rng.next(), layer });
    }
    x = end + gap + rng.next() * gap;
  }
  return lots;
}

/** Orders lots so the town grows outward from the plant, with some jitter. */
function assignStages(lots: Lot[], seed: number, firstStage: number, mainCount: (s: number) => number): void {
  const rng = createRng(seed);
  const keyed = lots.map((l) => {
    const d = Math.abs(l.x + l.w / 2 - CITY_W / 2) / (CITY_W / 2);
    return { l, k: d + rng.next() * 0.22 };
  });
  keyed.sort((a, b) => a.k - b.k);
  let stage = firstStage;
  keyed.forEach(({ l }, rank) => {
    while (stage < 40 && rank >= mainCount(stage)) stage++;
    l.appear = stage;
  });
}

let lotCache: Lot[] | null = null;
function allLots(): Lot[] {
  if (lotCache) return lotCache;
  const front = makeLots('front', 7101, 18, 44, 3);
  const back = makeLots('back', 9203, 22, 52, 2);
  // Front: a few houses at stage 1, most lots filled by stage 20, the outer rest in endless.
  assignStages(front, 31, 1, (s) => Math.round(4 + (front.length * 0.86 - 4) * Math.min(1, ((s - 1) / 19) ** 0.85)) + Math.max(0, s - 20) * 2);
  // Back: high-rises start once the village becomes a town.
  assignStages(back, 47, 5, (s) => (s < 5 ? 0 : Math.round(back.length * 0.8 * Math.min(1, ((s - 4) / 16) ** 1.1)) + Math.max(0, s - 20) * 2));
  lotCache = [...back, ...front];
  return lotCache;
}

function heightAt(l: Lot, stage: number): number {
  const age = stage - l.appear;
  const endless = 1 + Math.min(0.4, Math.max(0, stage - 20) * 0.025);
  if (l.layer === 'front') {
    // Houses first; downtown lots turn into blocks as the town grows.
    const house = 28 + l.r * 14;
    if (stage < 6 || age < 3 || l.pot < 0.35) return house;
    const grow = Math.min(1, (age - 2) / 9) * Math.min(1, (stage - 5) / 12);
    return Math.max(house, (46 + l.pot * 150 * grow) * endless);
  }
  const grow = Math.min(1, (age + 1) / 7) * Math.min(1, (stage - 3) / 15);
  return (55 + l.pot * l.pot * 380 * grow + l.r * 30) * endless;
}

const fmt = (n: number) => Math.round(n * 10) / 10;

function rect(x: number, y: number, w: number, h: number): string {
  return `M${fmt(x)} ${fmt(y)}h${fmt(w)}v${fmt(h)}h${fmt(-w)}z`;
}

/** Small deterministic hash in [0,1). */
function hash(a: number, b: number, c: number): number {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function emptyLayer(): LayerGeometry {
  return {
    body: '',
    fresh: '',
    windows: Array(LIGHT_BUCKETS).fill(''),
    freshWindows: Array(LIGHT_BUCKETS).fill(''),
    beacons: [],
  };
}

/** Full skyline for a stage (memoize per stage in the UI). */
export function buildCity(stageIn: number): CityGeometry {
  const stage = Math.max(1, Math.min(60, Math.floor(stageIn) || 1));
  const geo: CityGeometry = { stage, buildings: [], back: emptyLayer(), front: emptyLayer(), windowCount: 0 };
  allLots().forEach((l, idx) => {
    if (l.appear > stage) return;
    const h = heightAt(l, stage);
    const kind: Building['kind'] = h < 44 ? 'house' : h < 150 ? 'block' : 'tower';
    const b: Building = { x: l.x, w: l.w, h, kind, layer: l.layer, fresh: l.appear === stage && stage > 1, antenna: kind === 'tower' && l.r > 0.55 };
    geo.buildings.push(b);
    const layer = l.layer === 'front' ? geo.front : geo.back;
    const top = CITY_H - h;
    let shape: string;
    if (kind === 'house') {
      const roof = Math.min(14, l.w * 0.38);
      shape = `M${l.x} ${CITY_H}V${fmt(top)}L${fmt(l.x + l.w / 2)} ${fmt(top - roof)}L${l.x + l.w} ${fmt(top)}V${CITY_H}z`;
    } else if (kind === 'tower' && l.r > 0.3) {
      // Stepped crown.
      const inset = Math.max(3, Math.round(l.w * 0.18));
      const step = 10 + l.r * 14;
      shape = rect(l.x, top + step, l.w, h - step) + rect(l.x + inset, top, l.w - inset * 2, step + 1);
    } else {
      shape = rect(l.x, top, l.w, h);
    }
    if (b.antenna) shape += rect(l.x + l.w / 2 - 0.8, top - 16 - l.r * 10, 1.6, 17 + l.r * 10);
    if (b.fresh) layer.fresh += shape;
    else layer.body += shape;
    if (b.antenna) layer.beacons.push({ x: l.x + l.w / 2, y: top - 16 - l.r * 10 });

    // Windows.
    const target = b.fresh ? layer.freshWindows : layer.windows;
    if (kind === 'house') {
      const n = l.w > 30 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const wx = l.x + (l.w / (n + 1)) * (i + 1) - 2;
        target[Math.floor(hash(idx, i, 1) * LIGHT_BUCKETS)] += rect(wx, top + h * 0.3, 4, 6);
        geo.windowCount++;
      }
      return;
    }
    const sx = l.layer === 'front' ? 7 : 8;
    const sy = l.layer === 'front' ? 10 : 12;
    const cols = Math.max(1, Math.floor((l.w - 6) / sx));
    const rows = Math.max(1, Math.floor((h - (kind === 'tower' ? 34 : 10)) / sy));
    const x0 = l.x + (l.w - (cols - 1) * sx - 3) / 2;
    const density = l.layer === 'front' ? 0.72 : 0.5;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (hash(idx, r, c + 7) > density) continue;
        const y = CITY_H - 8 - (r + 1) * sy;
        target[Math.floor(hash(idx, c, r + 101) * LIGHT_BUCKETS)] += rect(x0 + c * sx, y, 3, 5);
        geo.windowCount++;
      }
    }
  });
  return geo;
}

/** Number of lit window buckets for a light level in [0, 1]. */
export function litBuckets(level: number): number {
  if (!(level > 0)) return 0;
  return Math.min(LIGHT_BUCKETS, Math.round(level * LIGHT_BUCKETS));
}

/** Power-line pylons (x positions) on each side of the plant. */
export const PYLONS = [600, 420, 240, 60, 1000, 1180, 1360, 1540];
