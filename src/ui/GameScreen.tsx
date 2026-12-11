/** The in-run screen: game loop, HUD, reactor, slots, offers, end-of-run overlays and hints. */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  MAIN_CYCLES,
  PERK_EVERY,
  TICKS_PER_CYCLE,
  TUTORIAL_HINTS,
  canReroll,
  chooseOffer,
  choosePerk,
  currentBreakdown,
  endRun,
  enterEndless,
  msPerTick,
  rerollOffer,
  rpForRun,
  runSummary,
  skipOffer,
  tick,
  ticksForElapsed,
  type RunState,
  type SaveData,
  type TickResult,
} from '../game';
import { Breakdown } from './Breakdown';
import { City, type CityMood } from './City';
import { devHook } from './devHook';
import { formatNumber, reactorIntensity, townName } from './format';
import { Icon } from './icons';
import { OfferPanel } from './OfferPanel';
import { PerkPanel } from './PerkPanel';
import { Reactor, type Burst, type BurstKind } from './Reactor';
import { storeRun } from './runStorage';
import { PerkList, SetBonuses } from './SetBonuses';
import { Slots } from './Slots';

export type Speed = 1 | 3;

interface GameScreenProps {
  initialRun: RunState;
  save: SaveData;
  speed: Speed;
  onSpeed: (s: Speed) => void;
  onHintSeen: (id: string) => void;
  /** Records the finished run (exactly once) and returns the RP earned. */
  onRunOver: (run: RunState) => number;
  onNewRun: () => void;
  onExit: () => void;
}

interface Floater {
  id: number;
  born: number;
  text: string;
  tags: string[];
  kind: string;
  x: number;
  big: boolean;
}

const FX_LIFETIME = 1500;
let fxId = 0;

export function GameScreen({ initialRun, save, speed, onSpeed, onHintSeen, onRunOver, onNewRun, onExit }: GameScreenProps) {
  const [run, setRun] = useState(initialRun);
  const runRef = useRef(initialRun);
  const [paused, setPaused] = useState(false);
  const [hiddenPause, setHiddenPause] = useState(false);
  const pausedRef = useRef(false);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [bursts, setBursts] = useState<(Burst & { born: number })[]>([]);
  const [pulse, setPulse] = useState(0);
  const [dealt, setDealt] = useState(0);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const pausedBeforeConfirm = useRef(false);
  const [rpEarned, setRpEarned] = useState<number | null>(null);

  const setPause = useCallback((p: boolean) => {
    pausedRef.current = p;
    setPaused(p);
    if (!p) setHiddenPause(false);
  }, []);

  const addEffects = useCallback((results: TickResult[]) => {
    const now = performance.now();
    const newFloaters: Floater[] = [];
    const newBursts: (Burst & { born: number })[] = [];
    for (const r of results) {
      const tags: string[] = [];
      if (r.pulse && r.breakdown.pulseMult > 1) tags.push(`PULSE ×${formatNumber(r.breakdown.pulseMult)}`);
      if (r.crit) tags.push(`CRIT ×${r.breakdown.critMult}`);
      if (r.echo) tags.push(`ECHO ×${1 + r.echo}`);
      const kind = r.crit ? 'crit' : r.echo ? 'echo' : r.pulse && r.breakdown.pulseMult > 1 ? 'capacitor' : 'plain';
      newFloaters.push({
        id: ++fxId,
        born: now,
        text: `+${formatNumber(r.amount)}`,
        tags,
        kind,
        x: Math.round((Math.random() - 0.5) * 120),
        big: tags.length > 0,
      });
      const kinds: BurstKind[] = [];
      if (r.pulse && r.breakdown.pulseMult > 1) kinds.push('capacitor');
      if (r.crit) kinds.push('crit');
      if (r.echo) kinds.push('echo');
      if (r.justSecured) kinds.push('secured');
      for (const k of kinds) newBursts.push({ id: ++fxId, kind: k, born: now });
    }
    const alive = <T extends { born: number }>(list: T[]) => list.filter((f) => now - f.born < FX_LIFETIME);
    setFloaters((f) => [...alive(f), ...newFloaters].slice(-24));
    if (newBursts.length) setBursts((b) => [...alive(b), ...newBursts].slice(-8));
    setPulse((p) => p + results.length);
  }, []);

  const commit = useCallback(
    (next: RunState, results: TickResult[] = []) => {
      const prev = runRef.current;
      runRef.current = next;
      setRun(next);
      storeRun(next);
      if (results.length) addEffects(results);
      if (prev.phase !== 'over' && next.phase === 'over') setRpEarned(onRunOver(next));
    },
    [addEffects, onRunOver],
  );

  // Game loop: real time → ticks via ticksForElapsed. Hidden-tab time is never caught up.
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let carry = 0;
    const frame = (now: number) => {
      const elapsed = now - last;
      last = now;
      const s = runRef.current;
      if (s.phase !== 'running') {
        carry = 0;
      } else if (!document.hidden) {
        const step = ticksForElapsed(carry, elapsed, pausedRef.current ? 0 : speedRef.current, s.secured);
        carry = step.carryMs;
        if (step.ticks > 0) {
          let cur = s;
          const results: TickResult[] = [];
          for (let n = 0; n < step.ticks && cur.phase === 'running'; n++) {
            const out = tick(cur);
            cur = out.state;
            results.push(out.result);
          }
          commit(cur, results);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const onVisibility = () => {
      if (document.hidden && runRef.current.phase === 'running' && !pausedRef.current) {
        pausedRef.current = true;
        setPaused(true);
        setHiddenPause(true);
      }
      last = performance.now();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [commit]);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    devHook.run = () => runRef.current;
    devHook.paused = () => pausedRef.current;
    return () => {
      delete devHook.run;
      delete devHook.paused;
    };
  }, []);

  const choose = useCallback(
    (i: number, slot?: number) => {
      const s = runRef.current;
      if (s.phase !== 'offer' || !s.offer[i]) return;
      commit(chooseOffer(s, i, slot));
    },
    [commit],
  );
  const pickPerk = useCallback(
    (i: number) => {
      const s = runRef.current;
      if (s.phase !== 'perk' || !s.perkOffer[i]) return;
      commit(choosePerk(s, i));
    },
    [commit],
  );
  const skip = useCallback(() => {
    if (runRef.current.phase !== 'offer') return;
    commit(skipOffer(runRef.current));
  }, [commit]);
  const reroll = useCallback(() => {
    if (!canReroll(runRef.current)) return;
    setDealt((d) => d + 1);
    commit(rerollOffer(runRef.current));
  }, [commit]);
  const cancelAbandon = useCallback(() => {
    setConfirmAbandon(false);
    setPause(pausedBeforeConfirm.current);
  }, [setPause]);
  const abandon = () => {
    setConfirmAbandon(false);
    commit(endRun(runRef.current));
  };
  const newRunFromVictory = () => {
    commit(endRun(runRef.current));
    onNewRun();
  };
  const endless = () => {
    setDealt((d) => d + 1);
    commit(enterEndless(runRef.current));
  };

  // Keyboard: Space pause, F speed, 1-4 perks, R restart, Esc closes dialogs. Offer keys live in OfferPanel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const s = runRef.current;
      if (confirmAbandon) {
        if (e.key === 'Escape') cancelAbandon();
        return;
      }
      if (e.key === ' ' && s.phase === 'running') {
        e.preventDefault();
        setPause(!pausedRef.current);
      } else if (e.key === 'f' || e.key === 'F') {
        onSpeed(speedRef.current === 1 ? 3 : 1);
      } else if (s.phase === 'perk' && /^[1-4]$/.test(e.key)) {
        pickPerk(Number(e.key) - 1);
      } else if (s.phase === 'over' && (e.key === 'r' || e.key === 'R')) {
        onNewRun();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmAbandon, cancelAbandon, pickPerk, onNewRun, onSpeed, setPause]);

  const b = currentBreakdown(run);
  const running = run.phase === 'running';
  const intensity = running || run.phase === 'offer' || run.phase === 'perk' ? reactorIntensity(b.rate) : run.phase === 'victory' ? 1 : 0;
  const progress = Math.min(1, run.target > 0 ? run.energy / run.target : 0);
  const secondsLeft = TICKS_PER_CYCLE - run.tick;
  const tickMs = msPerTick(paused ? 0 : speed, run.secured);
  const over = run.phase === 'over';
  const mood = over
    ? run.outcome === 'defeat'
      ? 'collapse'
      : 'victory'
    : run.phase === 'victory'
      ? 'victory'
      : paused
        ? 'paused'
        : run.secured
          ? 'secured'
          : 'normal';
  const cityMood: CityMood = over ? 'dark' : run.phase === 'victory' ? 'victory' : 'normal';
  const cityLight = running && !run.secured ? 0.08 + 0.92 * progress : 1;
  const failedStage = over && run.history.at(-1)?.success === false;

  const hint = TUTORIAL_HINTS.find(
    (h) =>
      !save.hintsSeen.includes(h.id) &&
      ((h.id === 'reactor' && running && run.cycle === 1) ||
        (h.id === 'modules' && run.phase === 'offer') ||
        (h.id === 'slots' && running && run.slots.some((m) => m !== null))),
  );

  return (
    <div className={`game phase-${run.phase} ${run.secured ? 'is-secured' : ''}`}>
      <City stage={run.cycle} light={cityLight} mood={cityMood} />
      <header className="topbar">
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            setPause(true);
            onExit();
          }}
          aria-label="Back to title (run is kept)"
          title="Title screen"
        >
          <Icon name="home" size={20} />
        </button>
        <div className="brand-sm">
          TINY<span>REACTOR</span>
        </div>
        <div className="cycle-label" data-testid="cycle">
          <span className="muted">Stage</span> <strong>{run.cycle}</strong>
          {run.cycle <= MAIN_CYCLES && !run.endless ? <span className="muted"> / {MAIN_CYCLES}</span> : <span className="endless-tag">Endless</span>}
        </div>
        <div className="controls">
          <button
            type="button"
            className={`icon-btn ${paused ? 'active' : ''}`}
            onClick={() => setPause(!paused)}
            disabled={!running}
            aria-label={paused ? 'Resume (Space)' : 'Pause (Space)'}
            aria-pressed={paused}
            title={paused ? 'Resume (Space)' : 'Pause (Space)'}
            data-action="pause"
          >
            <Icon name={paused ? 'play' : 'pause'} size={20} />
          </button>
          <div className="speed" role="group" aria-label="Speed (F)">
            {([1, 3] as const).map((s) => (
              <button key={s} type="button" className={speed === s ? 'on' : ''} aria-pressed={speed === s} onClick={() => onSpeed(s)} data-speed={s}>
                {s}x
              </button>
            ))}
          </div>
          <button
            type="button"
            className="icon-btn danger"
            onClick={() => {
              pausedBeforeConfirm.current = pausedRef.current;
              setPause(true);
              setConfirmAbandon(true);
            }}
            disabled={over || run.phase === 'victory'}
            aria-label="Abandon run"
            title="Abandon run"
            data-action="abandon"
          >
            <Icon name="close" size={20} />
          </button>
        </div>
      </header>

      <main className="arena">
        <div className="left-col">
          <aside className="panel cycle-panel">
            <div className="stat timer">
              <span className="stat-label">Stage ends in</span>
              <span className="stat-value" data-testid="countdown">
                {secondsLeft}
                <small>s</small>
                {run.secured && running && (
                  <span className="ff" title="Demand met: fast-forwarding">
                    »
                  </span>
                )}
              </span>
              <div className="timebar">
                <div style={{ transform: `scaleX(${run.tick / TICKS_PER_CYCLE})`, transitionDuration: `${Number.isFinite(tickMs) ? tickMs : 0}ms` }} />
              </div>
            </div>
            <div className="stat">
              <span className="stat-label">Demand</span>
              <span className="stat-value" data-testid="target">
                {formatNumber(run.target)}
              </span>
            </div>
            <div className="stat town">
              <span className="stat-label">Powering</span>
              <span className="town-name" data-testid="town">
                {townName(run.cycle)}
              </span>
            </div>
            <ol className="pips" aria-label={`Stage ${run.cycle} of ${MAIN_CYCLES}`}>
              {Array.from({ length: MAIN_CYCLES }, (_, i) => i + 1).map((c) => {
                const rec = run.history.find((h) => h.cycle === c);
                const state = rec ? (rec.success ? 'done' : 'failed') : c === run.cycle ? 'now' : '';
                return (
                  <li key={c} className={`${state} ${c % PERK_EVERY === 0 ? 'perk-stage' : ''}`} title={`Stage ${c}${c % PERK_EVERY === 0 ? ' · perk' : ''}`} />
                );
              })}
            </ol>
          </aside>
          <aside className="panel build-panel">
            <SetBonuses run={run} />
            <PerkList perks={run.perks} />
          </aside>
        </div>

        <section className="core-col">
          <div className="energy">
            <div className="energy-value" data-testid="energy">
              {formatNumber(run.energy)}
            </div>
            <div className="energy-rate">
              <strong data-testid="rate">+{formatNumber(b.rate)}</strong>/s
            </div>
          </div>
          <div className="reactor-wrap">
            <Reactor intensity={intensity} slots={run.slots} pulse={pulse} bursts={bursts} mood={mood} />
            <div className="floaters" aria-hidden="true">
              {floaters.map((f) => (
                <div key={f.id} className={`floater fl-${f.kind} ${f.big ? 'big' : ''}`} style={{ '--x': `${f.x}px` } as CSSProperties}>
                  {f.tags.length > 0 && <span className="fl-tags">{f.tags.join(' · ')}</span>}
                  {f.text}
                </div>
              ))}
            </div>
            {run.secured && running && (
              <div className="secured-banner" key={run.cycle}>
                Demand met
              </div>
            )}
            {paused && running && (
              <button type="button" className="paused-veil" onClick={() => setPause(false)}>
                <Icon name="play" size={28} />
                <span>{hiddenPause ? 'Paused while you were away' : 'Paused'}</span>
                <small>Tap or press Space to resume</small>
              </button>
            )}
          </div>
          <div
            className="progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            aria-label="Energy towards the demand"
          >
            <div className="progress-fill" style={{ transform: `scaleX(${progress})` }} />
            <div className="progress-text">
              <span>
                {formatNumber(run.energy)} / {formatNumber(run.target)}
              </span>
              <span>{run.secured ? 'POWERED' : `${Math.floor(progress * 100)}%`}</span>
            </div>
          </div>
        </section>

        <aside className="panel breakdown-panel">
          <h2 className="panel-title">Output</h2>
          <Breakdown run={run} />
        </aside>
      </main>

      <footer className="slot-bar">
        <Slots slots={run.slots} />
      </footer>

      {run.phase === 'offer' && (
        <div className="overlay offer-overlay">
          <OfferPanel run={run} dealt={dealt} onChoose={choose} onSkip={skip} onReroll={reroll} />
        </div>
      )}

      {run.phase === 'perk' && (
        <div className="overlay perk-overlay">
          <PerkPanel run={run} onChoose={pickPerk} />
        </div>
      )}

      {run.phase === 'victory' && (
        <div className="overlay end-overlay victory">
          <div className="celebrate" aria-hidden="true">
            <span />
            <span />
            <span />
            {Array.from({ length: 16 }, (_, i) => (
              <i key={i} style={{ '--a': `${i * 22.5}deg` } as CSSProperties} />
            ))}
          </div>
          <div className="end-card" role="dialog" aria-modal="true" aria-labelledby="end-title">
            <div className="victory-rays" aria-hidden="true" />
            <p className="eyebrow">Stage {MAIN_CYCLES} powered</p>
            <h2 id="end-title" className="end-title">
              The city shines
            </h2>
            <p className="end-sub">Your tiny reactor grew a hamlet into a megacity.</p>
            <RunStats run={run} />
            <p className="end-rp">
              +{rpForRun(runSummary(endRun(run)))} RP <span className="muted">on finishing</span>
            </p>
            <div className="end-actions">
              <button type="button" className="btn primary" onClick={newRunFromVictory} data-action="new-run" autoFocus>
                New run
              </button>
              <button type="button" className="btn" onClick={endless} data-action="endless">
                Endless mode
              </button>
            </div>
            <p className="muted small">Endless: demand grows ×1.4 per stage, +1 RP each, until the grid fails.</p>
          </div>
        </div>
      )}

      {over && (
        <div className={`overlay end-overlay ${run.outcome === 'victory' ? 'victory' : 'defeat'}`}>
          <div className="end-card" role="dialog" aria-modal="true" aria-labelledby="end-title">
            <p className="eyebrow">
              {run.outcome === 'victory'
                ? `Endless run ended at stage ${run.cycle}`
                : failedStage
                  ? `Demand not met at stage ${run.cycle}`
                  : `Abandoned at stage ${run.cycle}`}
            </p>
            <h2 id="end-title" className="end-title">
              {run.outcome === 'victory' ? 'Grid overloaded' : 'Blackout'}
            </h2>
            <p className="end-sub">
              {run.outcome === 'victory'
                ? 'The megacity finally outgrew its reactor.'
                : `The ${townName(run.cycle).toLowerCase()} went dark.`}
            </p>
            <RunStats run={run} />
            <p className="end-rp" data-testid="rp-earned">
              +{rpEarned ?? 0} RP <span className="muted">earned · {save.rp} RP total</span>
            </p>
            <div className="end-actions">
              <button type="button" className="btn primary" onClick={onNewRun} data-action="restart" autoFocus>
                Restart <kbd>R</kbd>
              </button>
              <button type="button" className="btn" onClick={onExit} data-action="title">
                Research &amp; title
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmAbandon && (
        <div className="overlay confirm-overlay">
          <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
            <h2 id="confirm-title">Abandon this run?</h2>
            <p>
              It counts as a {run.endless ? 'finished endless run' : 'defeat'}. You still earn{' '}
              <strong>{rpForRun(runSummary(endRun(run)))} RP</strong> for the stages you powered.
            </p>
            <div className="end-actions">
              <button type="button" className="btn" onClick={cancelAbandon} data-action="cancel-abandon" autoFocus>
                Keep playing
              </button>
              <button type="button" className="btn danger" onClick={abandon} data-action="confirm-abandon">
                Abandon run
              </button>
            </div>
          </div>
        </div>
      )}

      {hint && !confirmAbandon && (
        <div className={`hint hint-${hint.id}`} role="status">
          <span className="hint-step">
            Tip {TUTORIAL_HINTS.indexOf(hint) + 1}/{TUTORIAL_HINTS.length}
          </span>
          <p>{hint.text}</p>
          <button type="button" className="btn small" onClick={() => onHintSeen(hint.id)} data-action="dismiss-hint">
            Got it
          </button>
        </div>
      )}
    </div>
  );
}

function RunStats({ run }: { run: RunState }) {
  const last = run.history[run.history.length - 1];
  const cleared = run.history.filter((h) => h.success).length;
  return (
    <dl className="run-stats">
      <div>
        <dt>Stages powered</dt>
        <dd>{cleared}</dd>
      </div>
      {last && (
        <div>
          <dt>Last stage</dt>
          <dd>
            {formatNumber(last.energy)} <span className="muted">/ {formatNumber(last.target)}</span>
          </dd>
        </div>
      )}
      <div>
        <dt>Best tick</dt>
        <dd>{formatNumber(run.highestTick)}</dd>
      </div>
      <div>
        <dt>Best stage</dt>
        <dd>{formatNumber(run.highestCycleEnergy)}</dd>
      </div>
    </dl>
  );
}
