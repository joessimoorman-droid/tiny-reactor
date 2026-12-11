/** Perk pick after every 4th stage: 3 (or 4) run-long perks, keyboard 1-4. No skip. */
import { PERKS, type RunState } from '../game';
import { PerkGem, PerkTip } from './SetBonuses';
import { Tip } from './Tip';

export function PerkPanel({ run, onChoose }: { run: RunState; onChoose: (index: number) => void }) {
  return (
    <div className="perk-offer" role="dialog" aria-modal="true" aria-labelledby="perk-title">
      <header className="offer-head">
        <p className="eyebrow">Stage {run.cycle} · grid milestone</p>
        <h2 id="perk-title">Choose a perk</h2>
        <p className="offer-next">A perk lasts for the rest of this run.</p>
      </header>
      <div className={`perk-cards n-${run.perkOffer.length}`}>
        {run.perkOffer.map((p, i) => (
          <button
            key={p}
            type="button"
            className="perk-card"
            data-perk-card={i}
            style={{ animationDelay: `${i * 110}ms` }}
            onClick={() => onChoose(i)}
          >
            <span className="card-key" aria-hidden="true">
              {i + 1}
            </span>
            <span className="perk-emblem">
              <PerkGem id={p} size={34} />
            </span>
            <span className="perk-tag">Perk</span>
            <span className="perk-name">{PERKS[p].name}</span>
            <span className="perk-desc">{PERKS[p].description}</span>
          </button>
        ))}
      </div>
      {run.perks.length > 0 && (
        <div className="perk-owned">
          <span className="muted small">Your perks</span>
          {run.perks.map((p) => (
            <Tip key={p} content={<PerkTip id={p} />} className="perk-chip-wrap">
              <span className="perk-chip">
                <PerkGem id={p} size={14} />
                <span>{PERKS[p].name}</span>
              </span>
            </Tip>
          ))}
        </div>
      )}
    </div>
  );
}
