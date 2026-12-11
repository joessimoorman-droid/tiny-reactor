import { CYCLE_TARGETS, MODULES, MODULE_IDS, type Rarity } from '../game';
import { ScreenFrame } from './ScreenFrame';
import { ModuleBadge } from './Slots';

const RARITIES: Rarity[] = ['common', 'rare', 'legendary'];

export function HowTo({ onBack }: { onBack: () => void }) {
  return (
    <ScreenFrame title="How to play" onBack={onBack}>
      <section className="rules">
        <ol>
          <li>The reactor produces energy every second on its own. No clicking needed.</li>
          <li>
            Each cycle lasts 20 seconds. Reach the cycle's target before it ends or the run is over. Energy resets every
            cycle; modules stay.
          </li>
          <li>After each cleared cycle, pick one of three modules (or skip). When all slots are full, choose a module to replace.</li>
          <li>
            Clear cycle 10 to win. Targets: {CYCLE_TARGETS.join(', ')}. Then start a new run or push on in endless mode.
          </li>
          <li>Every run earns Research Points for permanent upgrades, even a lost one.</li>
          <li>
            Production order: base → additive bonuses (+%) → Overclock &amp; Twin Core → Capacitor &amp; crits → Echo →
            Singularity.
          </li>
        </ol>
        <p className="muted small">
          Controls: Space pause · F toggle 1x/3x · 1/2/3 pick a card · S skip · R reroll (or restart after a defeat) · Esc back.
        </p>
      </section>
      {RARITIES.map((r) => (
        <section key={r} className="glossary">
          <h2 className={`r-${r}`}>{r}</h2>
          <div className="glossary-grid">
            {MODULE_IDS.filter((id) => MODULES[id].rarity === r).map((id) => (
              <article key={id} className="gloss-item">
                <ModuleBadge id={id} size={24} />
                <div>
                  <h3>{MODULES[id].name}</h3>
                  <p>{MODULES[id].tooltip}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </ScreenFrame>
  );
}
