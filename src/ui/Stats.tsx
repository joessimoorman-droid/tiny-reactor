import type { SaveData } from '../game';
import { formatNumber } from './format';
import { ScreenFrame } from './ScreenFrame';

export function Stats({ save, onBack }: { save: SaveData; onBack: () => void }) {
  const s = save.stats;
  const tiles: [string, string][] = [
    ['Total runs', String(s.totalRuns)],
    ['Victories', String(s.victories)],
    ['Highest cycle', String(s.highestCycle)],
    ['Highest single tick', formatNumber(s.highestTick)],
    ['Highest cycle energy', formatNumber(s.highestCycleEnergy)],
    ['Research earned', `${s.totalRpEarned} RP`],
  ];
  return (
    <ScreenFrame title="Stats" onBack={onBack}>
      <div className="stat-tiles">
        {tiles.map(([label, value]) => (
          <div key={label} className="stat-tile">
            <span className="stat-label">{label}</span>
            <span className="stat-value">{value}</span>
          </div>
        ))}
      </div>
    </ScreenFrame>
  );
}
