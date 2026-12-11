/** Balance simulation: `npm run sim [runsPerStrategy]`. */
import {
  MAIN_CYCLES,
  MAX_UPGRADES,
  NO_UPGRADES,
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
import { BOTS, type Bot } from './bots';

declare const process: { argv: string[] };

const ENDLESS_CAP = 60;

interface RunOutcome {
  won: boolean;
  cycleReached: number;
  failedCycle2: boolean;
  cleared4: boolean;
  overkill10: number;
  endlessCleared: number;
}

export function playRun(bot: Bot, upgrades: UpgradeLevels, seed: number): RunOutcome {
  const botRng = createRng(seed ^ 0x9e3779b9);
  let s: RunState = startRun(runConfigFromUpgrades(upgrades), seed);
  let overkill10 = 0;
  for (;;) {
    s = finishCycle(s);
    if (s.phase === 'victory') {
      const last = s.history[s.history.length - 1];
      overkill10 = last.energy / last.target;
      s = enterEndless(s);
    }
    if (s.phase === 'over' || s.cycle >= MAIN_CYCLES + ENDLESS_CAP) break;
    const d = bot.decide(s, botRng);
    if (d.kind === 'reroll') s = rerollOffer(s);
    else if (d.kind === 'skip') s = skipOffer(s);
    else s = chooseOffer(s, d.index, d.slot);
    if (s.phase === 'offer') {
      const d2 = bot.decide(s, botRng);
      s = d2.kind === 'pick' ? chooseOffer(s, d2.index, d2.slot) : skipOffer(s);
    }
  }
  const cleared = s.history.filter((h) => h.success).length;
  return {
    won: cleared >= MAIN_CYCLES,
    cycleReached: Math.min(s.cycle, MAIN_CYCLES),
    failedCycle2: s.history.some((h) => h.cycle === 2 && !h.success),
    cleared4: cleared >= 4,
    overkill10,
    endlessCleared: Math.max(0, cleared - MAIN_CYCLES),
  };
}

const pctStr = (x: number) => `${(x * 100).toFixed(1)}%`;
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const a = [...xs].sort((p, q) => p - q);
  return a[Math.floor(a.length / 2)];
};

function main() {
  const runs = Number(process.argv[2]) || 2000;
  const rows: string[] = [
    '| Strategy | Upgrades | Win % | Avg cycle | Clears 1–4 % | Cycle-2 fail % | Overkill@10 median | Overkill@10 max | Avg endless cycles (wins) |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const [label, upgrades] of [
    ['none', NO_UPGRADES],
    ['maxed', MAX_UPGRADES],
  ] as const) {
    for (const bot of BOTS) {
      const res: RunOutcome[] = [];
      for (let i = 0; i < runs; i++) res.push(playRun(bot, upgrades, 1000 + i * 7919));
      const wins = res.filter((r) => r.won);
      const ok = wins.map((r) => r.overkill10);
      rows.push(
        `| ${bot.name} | ${label} | ${pctStr(wins.length / runs)} | ${(res.reduce((a, r) => a + r.cycleReached, 0) / runs).toFixed(2)} | ${pctStr(res.filter((r) => r.cleared4).length / runs)} | ${pctStr(
          res.filter((r) => r.failedCycle2).length / runs,
        )} | ${median(ok).toFixed(2)}x | ${Math.max(0, ...ok).toFixed(1)}x | ${(
          wins.reduce((a, r) => a + r.endlessCleared, 0) / Math.max(1, wins.length)
        ).toFixed(1)} |`,
      );
    }
  }
  console.log(`Runs per strategy: ${runs}\n`);
  console.log(rows.join('\n'));
}

main();
