/** Concise production breakdown: base parts → additive % → multipliers → tick events → energy/sec. */
import { currentBreakdown, type RunState } from '../game';
import { formatMult, formatNumber, formatPercent } from './format';

export function Breakdown({ run }: { run: RunState }) {
  const b = currentBreakdown(run);
  const steady = b.multiplierParts.filter((p) => p.source !== 'singularity');
  const singularity = b.multiplierParts.find((p) => p.source === 'singularity');
  const beatIn = b.pulseEvery - (run.tick % b.pulseEvery);
  const events: { key: string; label: string; value: string }[] = b.eventParts.map((p) => ({
    key: `${p.kind}-${p.source}`,
    label: p.label,
    value: formatMult(p.value),
  }));
  if (b.critChance > 0) events.push({ key: 'crit', label: `Crit ${Math.round(b.critChance * 100)}% chance`, value: formatMult(b.critMult) });

  return (
    <div className="breakdown">
      <section className="bd-group">
        <h3>
          Base <span className="bd-total">{formatNumber(b.base)}</span>
        </h3>
        {b.baseParts.map((p) => (
          <div className="bd-row" key={`${p.kind}-${p.source}`}>
            <span>{p.label}</span>
            <span>+{formatNumber(p.value)}</span>
          </div>
        ))}
      </section>

      {b.additiveParts.length > 0 && (
        <section className="bd-group">
          <h3>
            Bonus <span className="bd-total">{formatPercent(b.additiveTotal)}</span>
          </h3>
          {b.additiveParts.map((p) => (
            <div className="bd-row" key={`${p.kind}-${p.source}`}>
              <span>{p.label}</span>
              <span>{formatPercent(p.value)}</span>
            </div>
          ))}
        </section>
      )}

      {(steady.length > 0 || singularity) && (
        <section className="bd-group">
          <h3>Multipliers</h3>
          {steady.map((p) => (
            <div className="bd-row" key={`${p.kind}-${p.source}`}>
              <span>{p.label}</span>
              <span>{formatMult(p.value)}</span>
            </div>
          ))}
          {singularity && (
            <div className="bd-row">
              <span>
                {singularity.label} <em>last</em>
              </span>
              <span>{formatMult(singularity.value)}</span>
            </div>
          )}
        </section>
      )}

      {(events.length > 0 || run.phase === 'running') && (
        <section className="bd-group">
          <h3>
            Tick events {run.phase === 'running' && <span className="bd-total">next pulse {beatIn}s</span>}
          </h3>
          {events.map((e) => (
            <div className={`bd-row ev-${e.key}`} key={e.key}>
              <span>{e.label}</span>
              <span>{e.value}</span>
            </div>
          ))}
        </section>
      )}

      <div className="bd-result">
        <span>Energy / sec</span>
        <strong>{formatNumber(b.rate)}</strong>
      </div>
      {run.slots.every((s) => s === null) && <p className="bd-hint">Power a stage to install your first core.</p>}
    </div>
  );
}
