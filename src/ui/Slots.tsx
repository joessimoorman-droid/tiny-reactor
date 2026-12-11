/** Core badges, category glyphs, level pips, tooltips and the slot grid (view + placement modes). */
import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, CORES, MAX_CORE_LEVEL, type Category, type CoreId, type Placement, type Slots as SlotList } from '../game';
import { Icon } from './icons';
import { Tip } from './Tip';

export function CatGlyph({ category, size = 14 }: { category: Category; size?: number }) {
  return (
    <span className={`cat-glyph c-${category}`} title={CATEGORIES[category].name}>
      <Icon name={`cat-${category}`} size={size} />
    </span>
  );
}

export function CategoryChip({ category }: { category: Category }) {
  return (
    <span className={`cat-chip c-${category}`}>
      <Icon name={`cat-${category}`} size={13} />
      {CATEGORIES[category].name}
    </span>
  );
}

export function LevelPips({ level, className = '' }: { level: number; className?: string }) {
  return (
    <span className={`lvl-pips ${level >= MAX_CORE_LEVEL ? 'max' : ''} ${className}`} role="img" aria-label={`Level ${level} of ${MAX_CORE_LEVEL}`}>
      {Array.from({ length: MAX_CORE_LEVEL - 1 }, (_, i) => (
        <span key={i} className={i < level - 1 ? 'on' : ''} />
      ))}
    </span>
  );
}

export function CoreBadge({ id, size = 26 }: { id: CoreId; size?: number }) {
  return (
    <span className={`module-badge r-${CORES[id].rarity}`}>
      <Icon name={CORES[id].icon} size={size} />
    </span>
  );
}

/** Tooltip body for a core; with `level`, also its current level and current effect. */
export function CoreTip({ id, level }: { id: CoreId; level?: number }) {
  const m = CORES[id];
  return (
    <>
      <div className="tip-head">
        <span className={`tip-name r-${m.rarity}`}>{m.name}</span>
        <span className={`rarity-tag r-${m.rarity}`}>{m.rarity}</span>
      </div>
      <div className="tip-meta">
        <CategoryChip category={m.category} />
        {level !== undefined && (
          <span className="tip-level">
            Lv {level}/{MAX_CORE_LEVEL} <LevelPips level={level} />
          </span>
        )}
      </div>
      {level !== undefined ? (
        <>
          <p className="tip-now">Now: {m.effect(level)}</p>
          <p>{m.tooltip.startsWith(m.description) ? `At level 1: ${m.tooltip}` : m.tooltip}</p>
        </>
      ) : (
        <p>{m.tooltip}</p>
      )}
    </>
  );
}

export interface SlotTarget {
  placement: Placement;
  /** Level after an upgrade (or install level). */
  toLevel: number;
}

interface SlotsProps {
  slots: SlotList;
  /** 'place': slots are drop targets / buttons for the selected offer card. */
  mode?: 'view' | 'place';
  targets?: SlotTarget[] | null;
  /** Slot under the dragged card. */
  hover?: number | null;
  /** Slot waiting for replace confirmation. */
  confirm?: number | null;
  onSlot?: (slot: number) => void;
  compact?: boolean;
}

interface LevelUp {
  slot: number;
  level: number;
  key: number;
}

let upKey = 0;

const PLACEMENT_TEXT: Record<Placement, string> = { install: 'Install', upgrade: 'Upgrade', replace: 'Replace', maxed: 'Max level' };

export function Slots({ slots, mode = 'view', targets, hover = null, confirm = null, onSlot, compact }: SlotsProps) {
  const placing = mode === 'place';
  const prev = useRef(slots);
  const [ups, setUps] = useState<LevelUp[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Level-up effect: a slot whose core stayed the same but gained levels.
  useEffect(() => {
    const before = prev.current;
    prev.current = slots;
    if (placing) return;
    const found: LevelUp[] = [];
    slots.forEach((s, i) => {
      const p = before[i];
      if (s && p && s.id === p.id && s.level > p.level) found.push({ slot: i, level: s.level, key: ++upKey });
    });
    if (!found.length) return;
    setUps((u) => [...u.filter((x) => !found.some((f) => f.slot === x.slot)), ...found]);
    const keys = found.map((f) => f.key);
    timers.current.push(setTimeout(() => setUps((u) => u.filter((x) => !keys.includes(x.key))), 1600));
  }, [slots, placing]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  return (
    <div className={`slots ${placing ? 'placing' : ''} ${targets ? 'has-targets' : ''} ${compact ? 'compact' : ''}`} data-count={slots.length}>
      {slots.map((slot, i) => {
        const id = slot?.id ?? null;
        const def = id ? CORES[id] : null;
        const target = targets?.[i] ?? null;
        const up = ups.find((u) => u.slot === i);
        const confirming = confirm === i;
        const cls = [
          'slot',
          def ? `filled r-${def.rarity} c-${def.category}` : 'empty',
          target ? `pl-${target.placement}` : '',
          hover === i ? 'hover' : '',
          confirming ? 'confirming' : '',
          up ? 'leveled' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const body = (
          <>
            {def && slot ? (
              <>
                <CatGlyph category={def.category} size={12} />
                <CoreBadge id={def.id} size={compact ? 20 : 26} />
                <span className="slot-name">{def.name}</span>
                <LevelPips level={slot.level} />
              </>
            ) : (
              <>
                <span className="slot-empty-mark" />
                <span className="slot-name">Empty</span>
              </>
            )}
            {target && (
              <span className="slot-action">
                {confirming ? (
                  <>Tap again to replace</>
                ) : target.placement === 'upgrade' ? (
                  <>
                    <Icon name="upgrade" size={13} /> Lv {slot?.level} → {target.toLevel}
                  </>
                ) : (
                  PLACEMENT_TEXT[target.placement]
                )}
              </span>
            )}
            {up && (
              <span className="lvl-up-fx" key={up.key} aria-hidden="true">
                <i />
                <b>LV {up.level}</b>
              </span>
            )}
          </>
        );
        const key = `${i}-${id ?? 'empty'}`;
        if (placing) {
          const label = !target
            ? `Slot ${i + 1}`
            : target.placement === 'upgrade'
              ? `Upgrade ${def?.name} in slot ${i + 1}`
              : target.placement === 'install'
                ? `Install in empty slot ${i + 1}`
                : target.placement === 'replace'
                  ? `Replace ${def?.name} in slot ${i + 1}${confirming ? ' (confirm)' : ''}`
                  : `${def?.name} in slot ${i + 1} is at max level`;
          const button = (
            <button
              type="button"
              className={cls}
              data-slot={i}
              data-drop-slot={i}
              data-placement={target?.placement}
              disabled={!target || target.placement === 'maxed'}
              onClick={() => onSlot?.(i)}
              aria-label={label}
            >
              {body}
            </button>
          );
          return id && slot ? (
            <Tip key={key} content={<CoreTip id={id} level={slot.level} />} tapToggle={false} className="slot-wrap">
              {button}
            </Tip>
          ) : (
            <div key={key} className="slot-wrap">
              {button}
            </div>
          );
        }
        return id && slot && def ? (
          <Tip key={key} content={<CoreTip id={id} level={slot.level} />} className="slot-wrap">
            <button type="button" className={cls} data-slot={i} aria-label={`${def.name}, level ${slot.level}: ${def.effect(slot.level)}`}>
              {body}
            </button>
          </Tip>
        ) : (
          <div key={key} className="slot-wrap">
            <div className={cls} data-slot={i}>
              {body}
            </div>
          </div>
        );
      })}
    </div>
  );
}
