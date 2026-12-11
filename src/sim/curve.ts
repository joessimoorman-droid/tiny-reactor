/**
 * Balancing aid: per-stage median energy/target, failures, final cores and perks for one bot.
 * `npm run sim:curve [botName] [runs] [none|maxed]`
 */
import { CORES, MAIN_CYCLES, MAX_UPGRADES, NO_UPGRADES, cycleTarget } from '../game';
import { BOTS } from './bots';
import { playRun } from './play';

declare const process: { argv: string[] };

const q = (process.argv[2] ?? 'smart').toLowerCase();
const bot = BOTS.find((b) => b.name.toLowerCase() === q) ?? BOTS.find((b) => b.name.toLowerCase().includes(q));
if (!bot) throw new Error(`No bot matches "${q}"`);
const runs = Number(process.argv[3]) || 200;
const upgrades = process.argv[4] === 'maxed' ? MAX_UPGRADES : NO_UPGRADES;

const ratios: number[][] = Array.from({ length: MAIN_CYCLES + 1 }, () => []);
const cores: Record<string, number> = {};
const perks: Record<string, number> = {};
for (let i = 0; i < runs; i++) {
  const s = playRun(bot, upgrades, 1000 + i * 7919).final;
  for (const h of s.history) if (h.cycle <= MAIN_CYCLES) ratios[h.cycle].push(h.energy / h.target);
  for (const m of s.slots) if (m) cores[CORES[m.id].name] = (cores[CORES[m.id].name] ?? 0) + 1;
  for (const p of s.perks) perks[p] = (perks[p] ?? 0) + 1;
}

const median = (a: number[]) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : 0);
const top = (r: Record<string, number>) =>
  Object.entries(r)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `${k} ${(v / runs).toFixed(2)}`)
    .join(', ');

console.log(bot.name);
for (let c = 1; c <= MAIN_CYCLES; c++) {
  const r = ratios[c];
  console.log(`stage ${c}: target ${cycleTarget(c)}, reached ${r.length}, median ×${median(r).toFixed(2)}, failed ${r.filter((x) => x < 1).length}`);
}
console.log(`final cores per run: ${top(cores)}`);
console.log(`perks per run: ${top(perks)}`);
