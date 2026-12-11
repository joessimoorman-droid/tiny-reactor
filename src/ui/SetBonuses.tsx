/** Compact set-bonus panel (current state: active tier and the next tier) and the run's perks. */
import type { CSSProperties } from 'react';
import { CATEGORIES, MASTERY_PER_LEVEL, PERKS, setBonusStatus, type PerkId, type RunState, type SetStatus } from '../game';
import { shortSetLabel } from './format';
import { Icon } from './icons';
import { CatGlyph } from './Slots';
import { Tip } from './Tip';

function nextValue(s: SetStatus): number | null {
  const tier = CATEGORIES[s.category].tiers[s.activeTier + 1];
  return tier ? tier.value * (1 + MASTERY_PER_LEVEL * s.masteryLevel) : null;
}

function SetTip({ s }: { s: SetStatus }) {
  const def = CATEGORIES[s.category];
  return (
    <>
      <div className="tip-head">
        <span className="tip-name">
          {def.setName} <span className="muted">· {def.name} set</span>
        </span>
      </div>
      <p>
        {def.theme} Cores of this category installed: {s.count}
        {s.effectiveCount !== s.count ? ` (counts as ${s.effectiveCount})` : ''}.
      </p>
      <ul className="tip-tiers">
        {def.tiers.map((t, i) => (
          <li key={t.count} className={i === s.activeTier ? 'on' : i < s.activeTier ? 'past' : ''}>
            <b>{t.count}</b> {def.describe(t.value * (1 + MASTERY_PER_LEVEL * s.masteryLevel))}
          </li>
        ))}
      </ul>
      {s.masteryLevel > 0 && <p className="muted">Mastery {s.masteryLevel}: bonuses +{s.masteryLevel * MASTERY_PER_LEVEL * 100}%.</p>}
    </>
  );
}

function Dots({ s }: { s: SetStatus }) {
  const max = CATEGORIES[s.category].tiers.at(-1)!.count;
  return (
    <span className="set-dots" aria-hidden="true">
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={`${i < s.effectiveCount ? 'on' : ''} ${(i + 1) % 2 === 0 ? 'tier' : ''}`} />
      ))}
    </span>
  );
}

export function SetBonuses({ run, variant = 'list' }: { run: RunState; variant?: 'list' | 'row' }) {
  const all = setBonusStatus(run.slots, run.perks, run.config.mastery);
  const shown = all.filter((s) => s.effectiveCount > 0);
  return (
    <div className={`sets sets-${variant}`} data-testid="set-panel">
      {variant === 'list' && <h2 className="panel-title">Set bonuses</h2>}
      {shown.length === 0 && <p className="sets-empty muted">Two cores of one category give a set bonus.</p>}
      {shown.map((s) => {
        const nv = nextValue(s);
        return (
          <Tip key={s.category} content={<SetTip s={s} />} className={`set-row c-${s.category} ${s.activeTier >= 0 ? 'active' : ''}`}>
            <button type="button" className="set-btn" data-set={s.category} aria-label={`${s.name} set: ${s.activeText ?? 'inactive'}`}>
              <CatGlyph category={s.category} size={14} />
              <span className="set-name">{s.name}</span>
              <Dots s={s} />
              <span className="set-info">
                <span className="set-val">{s.activeTier >= 0 ? shortSetLabel(s.category, s.value) : `${s.effectiveCount}/${s.next?.count} cores`}</span>
                {variant === 'list' && s.next && nv !== null && (
                  <span className="set-next">
                    {s.next.count} → {shortSetLabel(s.category, nv)}
                  </span>
                )}
              </span>
            </button>
          </Tip>
        );
      })}
    </div>
  );
}

export function PerkTip({ id }: { id: PerkId }) {
  return (
    <>
      <div className="tip-head">
        <span className="tip-name">{PERKS[id].name}</span>
        <span className="perk-tag">Perk</span>
      </div>
      <p>{PERKS[id].description}</p>
    </>
  );
}

export function PerkGem({ id, size = 16 }: { id: PerkId; size?: number }) {
  return (
    <span className="perk-gem" style={{ '--g': `${Math.round(size * 1.9)}px` } as CSSProperties}>
      <Icon name={PERKS[id].icon} size={size} />
    </span>
  );
}

export function PerkList({ perks }: { perks: readonly PerkId[] }) {
  return (
    <div className="perk-list" data-testid="perk-list">
      <h2 className="panel-title">Perks</h2>
      {perks.length === 0 ? (
        <p className="sets-empty muted">A perk every 4 stages.</p>
      ) : (
        <div className="perk-chips">
          {perks.map((p) => (
            <Tip key={p} content={<PerkTip id={p} />} className="perk-chip-wrap">
              <button type="button" className="perk-chip" data-perk={p} aria-label={`${PERKS[p].name}: ${PERKS[p].description}`}>
                <PerkGem id={p} size={14} />
                <span>{PERKS[p].name}</span>
              </button>
            </Tip>
          ))}
        </div>
      )}
    </div>
  );
}
