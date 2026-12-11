/** Plays one full run with a bot (no UI). */
import {
  MAIN_CYCLES,
  choosePerk,
  chooseOffer,
  createRng,
  enterEndless,
  finishCycle,
  rerollOffer,
  runConfigFromUpgrades,
  skipOffer,
  startRun,
  type RunState,
  type UpgradeLevels,
} from '../game';
import type { Bot } from './bots';

const ENDLESS_CAP = 40;

export interface RunOutcome {
  won: boolean;
  cycleReached: number;
  earlyLoss: boolean;
  cleared6: boolean;
  overkill: number;
  endlessCleared: number;
  upgrades: number;
  installs: number;
  /** Final run state (for analysis tools). */
  final: RunState;
}

export function playRun(bot: Bot, upgrades: UpgradeLevels, seed: number): RunOutcome {
  const botRng = createRng(seed ^ 0x9e3779b9);
  let s: RunState = startRun(runConfigFromUpgrades(upgrades), seed);
  let overkill = 0;
  let ups = 0;
  let installs = 0;
  for (let guard = 0; guard < 10000; guard++) {
    if (s.phase === 'running') s = finishCycle(s);
    if (s.phase === 'victory') {
      const last = s.history[s.history.length - 1];
      overkill = last.energy / last.target;
      s = enterEndless(s);
    }
    if (s.phase === 'over' || s.cycle >= MAIN_CYCLES + ENDLESS_CAP) break;
    if (s.phase === 'perk') {
      s = choosePerk(s, bot.decidePerk(s, botRng));
      continue;
    }
    const d = bot.decide(s, botRng);
    if (d.kind === 'reroll') s = s.freeRerolls + s.rerollsLeft > 0 ? rerollOffer(s) : skipOffer(s);
    else if (d.kind === 'skip') s = skipOffer(s);
    else {
      const cur = s.slots[d.slot];
      if (cur && cur.id === s.offer[d.index]) ups++;
      else installs++;
      s = chooseOffer(s, d.index, d.slot);
    }
  }
  const cleared = s.history.filter((h) => h.success).length;
  return {
    won: cleared >= MAIN_CYCLES,
    cycleReached: Math.min(s.cycle, MAIN_CYCLES),
    earlyLoss: s.history.some((h) => h.cycle <= 3 && !h.success),
    cleared6: cleared >= 6,
    overkill,
    endlessCleared: Math.max(0, cleared - MAIN_CYCLES),
    upgrades: ups,
    installs,
    final: s,
  };
}

