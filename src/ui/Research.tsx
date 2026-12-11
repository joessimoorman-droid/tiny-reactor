import {
  CATEGORIES,
  CORES,
  MASTERY_PER_LEVEL,
  PERKS,
  PERK_IDS,
  RP_PER_CYCLE,
  RP_PER_ENDLESS_CYCLE,
  RP_VICTORY_BONUS,
  UPGRADES,
  UPGRADE_IDS,
  canPurchase,
  maxLevel,
  nextUpgradeCost,
  type SaveData,
  type UpgradeGroup,
  type UpgradeId,
} from '../game';
import { Icon } from './icons';
import { ScreenFrame } from './ScreenFrame';
import { CatGlyph, CategoryChip, CoreBadge } from './Slots';

interface ResearchProps {
  save: SaveData;
  runActive: boolean;
  onBuy: (id: UpgradeId) => void;
  onBack: () => void;
}

const GROUPS: { id: UpgradeGroup; title: string; intro: string }[] = [
  { id: 'reactor', title: 'Reactor', intro: 'The reactor itself: base output, slots, offers.' },
  { id: 'perks', title: 'Perks', intro: 'More and better perk choices every 4 stages.' },
  { id: 'cores', title: 'Cores', intro: 'New cores that can appear in offers.' },
  { id: 'categories', title: 'Categories', intro: 'Stronger set bonuses for one category.' },
];

const REACTOR_ICONS: Partial<Record<UpgradeId, string>> = {
  ignition: 'bolt',
  reroll: 'reroll',
  luck: 'luck',
  precharge: 'battery',
  seventhSlot: 'slot',
  perkLibrary: 'cards',
  perkChoice: 'perk',
};

function Unlocks({ id, level }: { id: UpgradeId; level: number }) {
  const u = UPGRADES[id];
  if (u.unlocksCore) {
    const c = CORES[u.unlocksCore];
    return (
      <div className="unlocks">
        <div className="unlock-core">
          <CoreBadge id={c.id} size={20} />
          <div>
            <strong>{c.name}</strong> <CategoryChip category={c.category} />
            <p>{c.description}</p>
          </div>
        </div>
      </div>
    );
  }
  if (id === 'perkLibrary') {
    return (
      <ul className="unlocks unlock-list">
        {[1, 2].map((lv) => (
          <li key={lv} className={level >= lv ? 'got' : ''}>
            <span className="muted">Lv {lv}</span>{' '}
            {PERK_IDS.filter((p) => PERKS[p].libraryLevel === lv)
              .map((p) => PERKS[p].name)
              .join(', ')}
          </li>
        ))}
      </ul>
    );
  }
  if (u.category) {
    const def = CATEGORIES[u.category];
    return (
      <p className="unlocks muted small">
        {def.setName}: {def.describe(def.tiers[0].value * (1 + MASTERY_PER_LEVEL * level))
          .replace(/\.$/, '')} at {def.tiers[0].count} cores{level > 0 ? ' (with mastery)' : ''}.
      </p>
    );
  }
  return null;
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
        Research Points come from every run: {RP_PER_CYCLE} per powered stage, +{RP_VICTORY_BONUS} for a victory, +{RP_PER_ENDLESS_CYCLE} per
        endless stage.
        {runActive && ' Research bought now applies from your next run.'}
      </p>
      {GROUPS.map((g) => (
        <section key={g.id} className="research-group" data-group={g.id}>
          <header className="research-head">
            <h2>{g.title}</h2>
            <span className="muted small">{g.intro}</span>
          </header>
          <div className="upgrades">
            {UPGRADE_IDS.filter((id) => UPGRADES[id].group === g.id).map((id) => {
              const u = UPGRADES[id];
              const level = save.upgrades[id];
              const max = maxLevel(id);
              const cost = nextUpgradeCost(save, id);
              const isUnlock = !!u.unlocksCore;
              return (
                <article
                  key={id}
                  className={`upgrade ${cost === null ? 'maxed' : ''} ${u.category ? `c-${u.category}` : ''} ${isUnlock ? 'unlock' : ''}`}
                  data-upgrade={id}
                >
                  <header>
                    <span className="up-icon">
                      {u.category ? (
                        <CatGlyph category={u.category} size={18} />
                      ) : isUnlock ? (
                        <Icon name={level > 0 ? 'upgrade' : 'lock'} size={18} />
                      ) : (
                        <Icon name={REACTOR_ICONS[id] ?? 'plus'} size={18} />
                      )}
                    </span>
                    <h3>{u.name}</h3>
                    <span className="level" data-testid={`level-${id}`}>
                      {isUnlock ? (level > 0 ? 'Unlocked' : 'Locked') : `${level}/${max}`}
                    </span>
                  </header>
                  <p>{u.description}</p>
                  <Unlocks id={id} level={level} />
                  {!isUnlock && (
                    <div className="level-pips" aria-hidden="true">
                      {Array.from({ length: max }, (_, i) => (
                        <span key={i} className={i < level ? 'on' : ''} />
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    className={`btn small ${cost === null ? 'ghost' : 'primary'}`}
                    disabled={!canPurchase(save, id)}
                    onClick={() => onBuy(id)}
                  >
                    {cost === null ? (isUnlock ? 'Unlocked' : 'Maxed') : `${isUnlock ? 'Unlock' : 'Research'} · ${cost} RP`}
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </ScreenFrame>
  );
}
