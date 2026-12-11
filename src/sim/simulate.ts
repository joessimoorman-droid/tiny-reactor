/** Balance simulation: `npm run sim [runsPerStrategy] [botFilter] [none|maxed]`. */
import { MAX_UPGRADES, NO_UPGRADES } from '../game';
import { BOTS } from './bots';
import { playRun, type RunOutcome } from './play';

declare const process: { argv: string[] };

const pctStr = (x: number) => `${(x * 100).toFixed(1)}%`;
const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const a = [...xs].sort((p, q) => p - q);
  return a[Math.floor(a.length / 2)];
};

function main() {
  const runs = Number(process.argv[2]) || 1000;
  const filter = process.argv[3] ?? '';
  const only = process.argv[4] ?? '';
  const rows: string[] = [
    '| Strategy | Research | Win % | Avg stage | Clears 1–6 % | Loss ≤3 % | Overkill@20 median | Overkill@20 max | Avg endless (wins) | Upgrades / installs |',
    '|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const [label, upgrades] of [
    ['none', NO_UPGRADES],
    ['maxed', MAX_UPGRADES],
  ] as const) {
    if (only && only !== label) continue;
    for (const bot of BOTS) {
      if (filter && !bot.name.toLowerCase().includes(filter.toLowerCase())) continue;
      const res: RunOutcome[] = [];
      for (let i = 0; i < runs; i++) res.push(playRun(bot, upgrades, 1000 + i * 7919));
      const wins = res.filter((r) => r.won);
      const ok = wins.map((r) => r.overkill);
      const row = `| ${bot.name} | ${label} | ${pctStr(wins.length / runs)} | ${(res.reduce((a, r) => a + r.cycleReached, 0) / runs).toFixed(2)} | ${pctStr(
        res.filter((r) => r.cleared6).length / runs,
      )} | ${pctStr(res.filter((r) => r.earlyLoss).length / runs)} | ${median(ok).toFixed(2)}x | ${Math.max(0, ...ok).toFixed(1)}x | ${(
        wins.reduce((a, r) => a + r.endlessCleared, 0) / Math.max(1, wins.length)
      ).toFixed(1)} | ${(res.reduce((a, r) => a + r.upgrades, 0) / runs).toFixed(1)} / ${(res.reduce((a, r) => a + r.installs, 0) / runs).toFixed(1)} |`;
      rows.push(row);
      console.error(row);
    }
  }
  console.log(`Runs per strategy: ${runs}\n`);
  console.log(rows.join('\n'));
}

main();
