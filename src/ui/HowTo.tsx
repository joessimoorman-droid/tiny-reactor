import {
  CATEGORIES,
  CATEGORY_IDS,
  CORES,
  CORE_IDS,
  CYCLE_TARGETS,
  MAIN_CYCLES,
  MAX_CORE_LEVEL,
  PERKS,
  PERK_EVERY,
  PERK_IDS,
  UPGRADES,
  UPGRADE_IDS,
  runConfigFromUpgrades,
  type SaveData,
} from '../game';
import { Icon } from './icons';
import { ScreenFrame } from './ScreenFrame';
import { CatGlyph, CoreBadge } from './Slots';
import { PerkGem } from './SetBonuses';

export function HowTo({ save, onBack }: { save: SaveData; onBack: () => void }) {
  const config = runConfigFromUpgrades(save.upgrades);
  const unlockFor = (id: string) => UPGRADE_IDS.find((u) => UPGRADES[u].unlocksCore === id);
  return (
    <ScreenFrame title="How to play" onBack={onBack}>
      <section className="rules">
        <ol>
          <li>Your reactor powers a town that keeps growing. It makes energy every second on its own; no clicking needed.</li>
          <li>
            Each stage lasts 20 seconds. Meet the town's power <strong>demand</strong> before it ends or the lights go out and the run is
            over. Energy resets every stage; cores stay. Once the demand is met, the rest of the stage fast-forwards.
          </li>
          <li>
            After each powered stage, pick one core (or skip). Drag it onto a slot, or tap it and then tap a slot:
            <ul>
              <li>an empty slot installs a new copy at level 1;</li>
              <li>
                the same core upgrades it by one level (up to level {MAX_CORE_LEVEL}, five upgrades). Upgrades cost no slot; copies count for set
                bonuses;
              </li>
              <li>a different core replaces it (asks to confirm; the old core and its levels are lost).</li>
            </ul>
            Tapping the chosen card again installs it in the first empty slot.
          </li>
          <li>Two, four or six cores of one category unlock that category's set bonus (only the highest reached tier counts).</li>
          <li>After every {PERK_EVERY}th stage, choose one of three perks. Perks last for the whole run.</li>
          <li>
            Power stage {MAIN_CYCLES} to win. Demand: {CYCLE_TARGETS.join(', ')}. Then start a new run or push on in endless mode.
          </li>
          <li>Every run earns Research Points for permanent research, even a lost one.</li>
          <li>Production order each second: base → additive bonuses (+%) → steady multipliers → pulse, crits &amp; coils → Echo → Singularity.</li>
        </ol>
        <p className="muted small">
          Controls: Space pause · F toggle 1x/3x · 1–4 choose a card or perk (press a card's number again to install it in an empty slot) · S
          skip · R reroll (or restart after a defeat) · Esc cancel.
        </p>
      </section>

      <section className="glossary">
        <h2>Set bonuses</h2>
        <div className="glossary-grid">
          {CATEGORY_IDS.map((c) => {
            const def = CATEGORIES[c];
            return (
              <article key={c} className={`gloss-item c-${c}`}>
                <CatGlyph category={c} size={20} />
                <div>
                  <h3>
                    {def.name} · {def.setName}
                  </h3>
                  <p>{def.theme}</p>
                  <ul className="tier-list">
                    {def.tiers.map((t) => (
                      <li key={t.count}>
                        <b>{t.count}</b> {def.describe(t.value)}
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {CATEGORY_IDS.map((c) => (
        <section key={c} className={`glossary c-${c}`}>
          <h2 className="cat-heading">
            <CatGlyph category={c} size={16} /> {CATEGORIES[c].name} cores
          </h2>
          <div className="glossary-grid">
            {CORE_IDS.filter((id) => CORES[id].category === c).map((id) => {
              const m = CORES[id];
              const locked = m.locked && !config.unlockedCores.includes(id);
              const up = unlockFor(id);
              return (
                <article key={id} className={`gloss-item ${locked ? 'locked' : ''}`} data-core={id}>
                  <CoreBadge id={id} size={24} />
                  <div>
                    <h3>
                      {m.name} <span className={`rarity-tag r-${m.rarity}`}>{m.rarity}</span>
                    </h3>
                    {locked && up && (
                      <p className="lock-note">
                        <Icon name="lock" size={12} /> Locked · Research “{UPGRADES[up].name}” ({UPGRADES[up].costs[0]} RP)
                      </p>
                    )}
                    <p>{m.tooltip}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      <section className="glossary">
        <h2>Perks</h2>
        <div className="glossary-grid">
          {PERK_IDS.map((p) => {
            const locked = !config.unlockedPerks.includes(p);
            return (
              <article key={p} className={`gloss-item perk-item ${locked ? 'locked' : ''}`} data-perk={p}>
                <PerkGem id={p} size={18} />
                <div>
                  <h3>{PERKS[p].name}</h3>
                  {locked && (
                    <p className="lock-note">
                      <Icon name="lock" size={12} /> Locked · Perk Library {PERKS[p].libraryLevel}
                    </p>
                  )}
                  <p>{PERKS[p].description}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </ScreenFrame>
  );
}
