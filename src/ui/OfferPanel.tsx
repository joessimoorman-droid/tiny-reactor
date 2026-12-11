/** Between-cycle upgrade choice: three cards, replace-slot selection, skip and reroll. */
import { MODULES, canReroll, cycleTarget, firstEmptySlot, projectCycle, type RunState, type Slots as SlotList } from '../game';
import { formatNumber } from './format';
import { Icon } from './icons';
import { ModuleBadge, Slots } from './Slots';

interface OfferPanelProps {
  run: RunState;
  /** Card waiting for a slot choice (replace mode), or null. */
  picking: number | null;
  /** Bumped on reroll so the cards replay their reveal. */
  dealt: number;
  onPick: (index: number) => void;
  onReplace: (index: number) => void;
  onSlot: (slot: number) => void;
  onCancel: () => void;
  onSkip: () => void;
  onReroll: () => void;
}

const withModule = (slots: SlotList, slot: number, id: SlotList[number]): SlotList => slots.map((m, i) => (i === slot ? id : m));

export function OfferPanel({ run, picking, dealt, onPick, onReplace, onSlot, onCancel, onSkip, onReroll }: OfferPanelProps) {
  const last = run.history[run.history.length - 1];
  const nextCycle = run.cycle + 1;
  const nextTarget = cycleTarget(nextCycle);
  const empty = firstEmptySlot(run);
  const hasModules = run.slots.some((m) => m !== null);
  const skipForecast = projectCycle(run.slots, run.config);
  const pickedId = picking !== null ? run.offer[picking] : null;
  const slotForecasts = pickedId ? run.slots.map((_, i) => projectCycle(withModule(run.slots, i, pickedId), run.config)) : undefined;

  return (
    <div className="offer" role="dialog" aria-modal="true" aria-labelledby="offer-title">
      <header className="offer-head">
        <p className="eyebrow">{last ? `Cycle ${last.cycle} cleared · ${formatNumber(last.energy)} / ${formatNumber(last.target)}` : 'Endless mode'}</p>
        <h2 id="offer-title">{pickedId ? `Install ${MODULES[pickedId].name}` : 'Choose a module'}</h2>
        <p className="offer-next">
          Next: cycle {nextCycle}
          {run.endless || nextCycle > 10 ? ' · endless' : ''} · target <strong>{formatNumber(nextTarget)}</strong>
        </p>
      </header>

      {pickedId === null ? (
        <div className="cards" key={dealt}>
          {run.offer.map((id, i) => {
            const m = MODULES[id];
            const forecast = empty >= 0 ? projectCycle(withModule(run.slots, empty, id), run.config) : null;
            return (
              <div key={`${id}-${i}`} className={`card r-${m.rarity}`} style={{ animationDelay: `${i * 90}ms` }}>
                <button type="button" className="card-main" data-card={i} onClick={() => onPick(i)}>
                  <span className="card-key" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className={`rarity-tag r-${m.rarity}`}>{m.rarity}</span>
                  <ModuleBadge id={id} size={34} />
                  <span className="card-name">{m.name}</span>
                  <span className="card-desc">{m.description}</span>
                  <span className="card-rule">{m.tooltip}</span>
                  <span className="card-forecast">
                    {forecast !== null ? (
                      <>
                        Forecast <strong className={forecast >= nextTarget ? 'ok' : 'low'}>≈{formatNumber(forecast)}</strong>
                      </>
                    ) : (
                      <>Slots full · pick a slot to replace</>
                    )}
                  </span>
                </button>
                {empty >= 0 && hasModules && (
                  <button type="button" className="card-alt" onClick={() => onReplace(i)}>
                    Replace a module instead
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="replace-help">Select a slot. The forecast shows the next cycle with {MODULES[pickedId].name} in that slot.</p>
      )}

      <div className="offer-slots">
        <Slots
          slots={run.slots}
          mode={pickedId ? 'select' : 'view'}
          onSelect={onSlot}
          forecasts={slotForecasts}
          target={nextTarget}
          compact
        />
      </div>

      <footer className="offer-actions">
        {pickedId ? (
          <button type="button" className="btn ghost" onClick={onCancel}>
            Back to cards <kbd>Esc</kbd>
          </button>
        ) : (
          <>
            <button type="button" className="btn ghost" data-action="skip" onClick={onSkip}>
              Skip <span className="muted">(≈{formatNumber(skipForecast)})</span> <kbd>S</kbd>
            </button>
            {canReroll(run) && (
              <button type="button" className="btn ghost" data-action="reroll" onClick={onReroll}>
                <Icon name="reroll" size={16} /> Reroll ({run.rerollsLeft}) <kbd>R</kbd>
              </button>
            )}
          </>
        )}
      </footer>
    </div>
  );
}
