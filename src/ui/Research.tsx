import { UPGRADES, UPGRADE_IDS, canPurchase, maxLevel, nextUpgradeCost, type SaveData, type UpgradeId } from '../game';
import { ScreenFrame } from './ScreenFrame';

interface ResearchProps {
  save: SaveData;
  runActive: boolean;
  onBuy: (id: UpgradeId) => void;
  onBack: () => void;
}

export function Research({ save, runActive, onBuy, onBack }: ResearchProps) {
  return (
    <ScreenFrame
      title="Research"
      onBack={onBack}
      aside={
        <span className="rp-balance" data-testid="rp-balance">
          {save.rp} <small>RP</small>
        </span>
      }
    >
      <p className="screen-intro">
        Research Points come from every run: 1 per cleared cycle, +5 for a victory, +1 per endless cycle.
        {runActive && ' Upgrades bought now apply from your next run.'}
      </p>
      <div className="upgrades">
        {UPGRADE_IDS.map((id) => {
          const u = UPGRADES[id];
          const level = save.upgrades[id];
          const max = maxLevel(id);
          const cost = nextUpgradeCost(save, id);
          return (
            <article key={id} className={`upgrade ${cost === null ? 'maxed' : ''}`} data-upgrade={id}>
              <header>
                <h2>{u.name}</h2>
                <span className="level" data-testid={`level-${id}`}>
                  {level}/{max}
                </span>
              </header>
              <p>{u.description}</p>
              <div className="level-pips" aria-hidden="true">
                {Array.from({ length: max }, (_, i) => (
                  <span key={i} className={i < level ? 'on' : ''} />
                ))}
              </div>
              <button type="button" className={`btn small ${cost === null ? 'ghost' : 'primary'}`} disabled={!canPurchase(save, id)} onClick={() => onBuy(id)}>
                {cost === null ? 'Maxed' : `Research · ${cost} RP`}
              </button>
            </article>
          );
        })}
      </div>
    </ScreenFrame>
  );
}
