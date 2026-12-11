import { MODULES, type ModuleId, type Slots as SlotList } from '../game';
import { formatNumber } from './format';
import { Icon } from './icons';
import { Tip } from './Tip';

export function ModuleTip({ id }: { id: ModuleId }) {
  const m = MODULES[id];
  return (
    <>
      <div className="tip-head">
        <span className={`tip-name r-${m.rarity}`}>{m.name}</span>
        <span className={`rarity-tag r-${m.rarity}`}>{m.rarity}</span>
      </div>
      <p>{m.tooltip}</p>
    </>
  );
}

export function ModuleBadge({ id, size = 26 }: { id: ModuleId; size?: number }) {
  return (
    <span className={`module-badge r-${MODULES[id].rarity}`}>
      <Icon name={MODULES[id].icon} size={size} />
    </span>
  );
}

interface SlotsProps {
  slots: SlotList;
  /** 'select': every slot is a button that calls onSelect (replace-slot choice). */
  mode?: 'view' | 'select';
  onSelect?: (slot: number) => void;
  /** Forecast for each slot if the selected card replaced it (select mode). */
  forecasts?: number[];
  target?: number;
  compact?: boolean;
}

export function Slots({ slots, mode = 'view', onSelect, forecasts, target = 0, compact }: SlotsProps) {
  const selecting = mode === 'select';
  return (
    <div className={`slots ${selecting ? 'selecting' : ''} ${compact ? 'compact' : ''}`} data-count={slots.length}>
      {slots.map((id, i) => {
        const body = (
          <>
            {id ? <ModuleBadge id={id} size={compact ? 20 : 26} /> : <span className="slot-empty-mark" />}
            <span className="slot-name">{id ? MODULES[id].name : 'Empty'}</span>
            {selecting && forecasts && (
              <span className={`slot-forecast ${forecasts[i] >= target ? 'ok' : 'low'}`}>≈{formatNumber(forecasts[i])}</span>
            )}
          </>
        );
        const cls = `slot ${id ? `filled r-${MODULES[id].rarity}` : 'empty'}`;
        if (selecting) {
          const button = (
            <button
              type="button"
              className={cls}
              data-slot={i}
              onClick={() => onSelect?.(i)}
              aria-label={id ? `Replace ${MODULES[id].name} in slot ${i + 1}` : `Install in empty slot ${i + 1}`}
            >
              {body}
            </button>
          );
          return id ? (
            <Tip key={i} content={<ModuleTip id={id} />} tapToggle={false} className="slot-wrap">
              {button}
            </Tip>
          ) : (
            <div key={i} className="slot-wrap">
              {button}
            </div>
          );
        }
        return id ? (
          <Tip key={i} content={<ModuleTip id={id} />} className="slot-wrap">
            <button type="button" className={cls} data-slot={i} aria-label={`${MODULES[id].name}: ${MODULES[id].tooltip}`}>
              {body}
            </button>
          </Tip>
        ) : (
          <div key={i} className="slot-wrap">
            <div className={cls} data-slot={i}>
              {body}
            </div>
          </div>
        );
      })}
    </div>
  );
}
