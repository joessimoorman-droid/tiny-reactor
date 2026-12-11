# Tiny Reactor — Design decisions (spec review)

This file records how ambiguous or conflicting points in the original spec were settled.
All numbers are starting values; balancing (via simulation) may change them, and any change
must be recorded in the "Balancing log" section at the bottom.

## Timing
- 1 tick = 1 second of game time at 1x. A cycle is 20 ticks.
- Energy reaches the target → cycle is **secured** (celebration effect), but the cycle keeps
  running to tick 20 so overkill and "energy per cycle" records are visible. Remaining ticks
  after securing run automatically at 4x the current speed so the player never waits.
- Cycle ends at tick 20: success if energy ≥ target, else run over (defeat).
- Upgrade selection pauses the simulation. Tab hidden → auto pause.
- Speeds: 1x and 3x. Pause button.
- Real time → ticks: `ticksForElapsed(carryMs, elapsedMs, speed, secured)` returns whole ticks plus a
  carried remainder; speed 0 = paused (carry kept); at most 5 ticks per call (excess catch-up dropped).
- Target run time ≈ 5 minutes (10 cycles × ~20 s + picks).

## Production per tick (fixed calculation order)
Let tick index t = 1..20 within the cycle.
1. **Base** = startingBase (2 + permanent bonus)
   + 2 × Generators + 4 × Superconductors
   + 4 × Recyclers × emptySlots
   + converterBonus (accumulated: after each tick, += 0.2 × Converters; reset each cycle).
2. **Additive % bucket** (summed, then applied as ×(1 + sum)):
   - Amplifier: +60% per Generator, per Amplifier (i.e. 0.6 × A × G)
   - Resonator: +15% per installed module (itself included), per Resonator (0.15 × R × installed)
   - Accelerator: +6% per elapsed second, per Accelerator (0.06 × Acc × (t−1))
3. **Overclock**: ×1.5 per Overclock (multiplicative, ×1.5^n).
   **Twin Core**: each copy multiplies by ×(1 + 0.4 × other Twin Cores), i.e. total ×(1 + 0.4(n−1))^n
   (1→×1, 2→×1.96, 3→×5.83, 4→×23.4, 5→×119). Changed from the additive +30%·n(n−1) during
   balancing so a committed Twin build can snowball (see Balancing log).
4. **Tick events** on that amount:
   - Capacitor: if t % 5 == 0, ×(1 + 4 × Capacitors) (1 copy = ×5, 2 = ×9).
   - Critical Core: chance = 1 − 0.8^n; on crit ×3 (one roll, so stacking raises chance only).
5. **Echo Core**: if t % 5 == 0, the tick's output (after step 4) is produced (1 + Echo) times total.
   Echoes never trigger further echoes, capacitors or converters (no loops).
6. **Singularity**: ×2 per Singularity (×2^n), applied last.
- Displayed "energy/sec" = steps 1–3 × Singularity (the steady rate without tick events; Singularity
  is unconditional, so it is included in the display even though it is applied last).
- Battery: +30 energy per Battery at cycle start (plus permanent starting energy).
- Empty slots count includes the permanent 7th slot if unlocked.
- Tooltips must state exactly these rules, including how copies stack.

## Rarity
- Common: Generator, Superconductor, Battery, Recycler, Converter
- Rare: Overclock, Amplifier, Capacitor, Accelerator, Resonator, Twin Core, Critical Core
- Legendary: Echo Core, Singularity
- Rarity weights for the offer after cycle c: linear from 80/18/2 (c = 1) to 45/40/15 (c ≥ 10).
  Each Lucky Lattice level moves 6 points from common to rare (+4) and legendary (+2).
- Each card rolls a rarity, then a uniform module of that rarity not already in the offer.

## Offers (fairness)
- 3 distinct modules per offer.
- Every offer contains at least one module that raises flat base production (Generator,
  Superconductor, Converter, or Recycler when there are empty slots), so a bad hand can never
  dead-end a run. The first offer (after cycle 1) must make cycle 2 beatable with any pick
  of that guaranteed card; verify via simulation. Settled by making the cycle-2 target (40) equal to the
  bare reactor's output (2/s × 20), so any pick — or a skip — clears cycle 2 (tested for all seeds checked).
- Recycler counts as a "flat" card only when at least 2 slots are empty (so one stays empty after
  installing it).
- Picking a card installs it in the first empty slot by default; the player may instead drop it on an
  occupied slot to replace that module (this is how a Recycler build keeps slots empty).
- When slots are full: picking a card asks which slot to replace, or the player can skip.
- Free reroll (permanent upgrade) rerolls the whole offer once per run.

## Run flow
- Run = cycles 1–10. Winning cycle 10 → victory screen: "New run" or "Endless mode".
- Cycle targets: 30, 40, 70, 110, 170, 260, 380, 560, 820, 1200.
- Endless: an offer first, then target × 1.4 per cycle after 10; ends on first failure (still counts as
  a victory). Targets and energy are clamped to finite doubles (no NaN/Infinity).
- Defeat screen offers instant restart (one click).
- Abandoning an active run requires confirmation.

## Permanent progression (Research Points)
- RP awarded at run end: 1 per completed cycle (1–10), +5 bonus for victory, +1 per completed endless
  cycle. An abandoned run counts as a defeat and still awards RP for completed cycles.
- Upgrades (capped levels, cost per level):
  - Ignition: +1 starting base production per level (max 3; 4 / 8 / 14 RP)
  - Reroll: one free offer reroll per run (max 1; 6 RP)
  - Lucky Lattice: better rarity odds per level (max 3; 5 / 10 / 18 RP)
  - Pre-charge: +15 starting energy per cycle per level (max 3; 3 / 6 / 10 RP)
  - Seventh Slot: +1 module slot (max 1; 50 RP ≈ 3–4 winning runs of 15 RP)
- Everything maxed costs 134 RP.
- Stats: total runs, victories, highest cycle, highest single tick, highest energy in a cycle.
- Everything saved to localStorage under one versioned key; corrupt data falls back to defaults.

## Tutorial
- First run only: three short in-game hints (reactor/energy & target, module cards, slots &
  synergies). Dismissible, stored in save.

## Architecture
- `src/game/` pure TypeScript, no React: modules data, production calc, RNG (seedable),
  offer generation, run state machine (tick/advance), progression + persistence.
- `src/ui/` React components only. `src/sim/` simulation script runnable with `npm run sim`.
- Tests: Vitest. Deps: react, react-dom, vite, typescript, vitest, @vitejs/plugin-react, @types/react(-dom),
  plus tsx to run the simulation script.

## Balancing log
Tool: `npm run sim [runsPerStrategy]` (default 2000 runs per strategy, fixed seeds). Bots: random picks;
greedy flat (only flat modules); five themed bots (Generator+Amplifier, Capacitor+Echo,
Accelerator+multipliers, Recycler with empty slots, Twin Core stacking, Resonator+Critical) that take
their theme's cards and fall back to the best projected pick only when their choice would miss the next
target; and a smart bot that keeps the next cycle safe (projection ≥ 1.1 × next target) and otherwise
maximises long-term potential (projection with empty slots imagined as Generators). "Overkill@10" =
cycle-10 energy / target for winning runs.

1. **Starting values** (spec targets 30…1400, values from the rules above before changes).
   Smart 19% / themed 2–31% wins without upgrades; random bot failed cycle 2 in 5.7% of runs
   (Amplifier, Resonator, Twin Core or Echo alone could not reach 50); best possible 6-slot build without
   legendaries ≈ 1400 = 1.0× the cycle-10 target, so no build could exceed targets by a wide margin.
2. **Cycle 2 target 50 → 40** (= 2/s × 20): cycle-2 failure 0% for every bot and every first pick.
3. **Smart bot**: pure next-cycle greed was myopic (19%); switched to "safe, then best potential" (32%).
4. **Targets → 30, 40, 65, 100, 150, 220, 320, 450, 640, 900; Twin +30%→+50% per pair,
   Amplifier 25%→40%, Capacitor ×(1+2n)→×(1+3n)**: smart 83%, themed 37–72%, but still max overkill
   only ~4x: production saturates once slots fill (~cycle 7) while targets keep growing.
5. **Recycler 2→3 per empty slot, Amplifier 40%→50%, Accelerator 5%→6%**; targets nudged
   (…, 225, 330, 470, 670, 950). Recycler bot 2%→23%, Gen+Amp 37%→46%.
6. **Brute-force check of all 6-slot builds**: the ceiling was ~1.5× (no legendary) to ~4× (five
   Singularities) of the cycle-10 target, because every effect except Singularity scales at most
   ~1.6× per slot. To let excellent builds explode, **Twin Core became a compounding multiplier**
   (each copy ×(1 + k × other copies), step 3). Capacitor ×(1+3n)→×(1+4n).
7. **Targets → 30, 40, 70, 110, 170, 260, 380, 560, 820, 1200** to bring the smart bot from 88% to ~70%.
8. **Recycler 3→4, Amplifier 50%→60%** (Recycler bot 11%→42%, Gen+Amp 32%→38%).
9. **Twin Core k 0.35→0.4**: max no-upgrade overkill 8.0x → 11.9x; Twin bot win rate unchanged (~51%).

Final numbers (2000 runs per row, `npm run sim`):

| Strategy | Upgrades | Win % | Avg cycle | Clears 1–4 % | Cycle-2 fail % | Overkill@10 median | Overkill@10 max | Avg endless cycles (wins) |
|---|---|---|---|---|---|---|---|---|
| random picks | none | 0.8% | 7.33 | 95.9% | 0.0% | 1.20x | 1.6x | 0.1 |
| greedy flat | none | 0.0% | 7.42 | 100.0% | 0.0% | – | – | – |
| Generator+Amplifier | none | 37.8% | 9.43 | 100.0% | 0.0% | 1.13x | 2.1x | 0.4 |
| Capacitor+Echo | none | 58.1% | 9.71 | 100.0% | 0.0% | 1.21x | 2.9x | 0.7 |
| Accelerator+multipliers | none | 54.5% | 9.71 | 100.0% | 0.0% | 1.20x | 3.2x | 0.8 |
| Recycler (empty slots) | none | 42.3% | 9.69 | 99.4% | 0.0% | 1.10x | 2.2x | 0.1 |
| Twin Core stacking | none | 51.7% | 9.60 | 100.0% | 0.0% | 1.24x | 11.9x | 1.1 |
| Resonator+Critical | none | 55.4% | 9.66 | 99.6% | 0.0% | 1.28x | 3.0x | 0.9 |
| smart (projection) | none | 76.1% | 9.86 | 100.0% | 0.0% | 1.36x | 3.2x | 0.9 |
| random picks | maxed | 25.1% | 9.28 | 100.0% | 0.0% | 1.36x | 6.4x | 0.6 |
| greedy flat | maxed | 0.0% | 8.13 | 100.0% | 0.0% | – | – | – |
| Generator+Amplifier | maxed | 94.4% | 9.96 | 100.0% | 0.0% | 1.76x | 5.9x | 2.3 |
| Capacitor+Echo | maxed | 95.9% | 9.99 | 100.0% | 0.0% | 2.05x | 8.7x | 3.3 |
| Accelerator+multipliers | maxed | 97.2% | 9.99 | 100.0% | 0.0% | 2.12x | 10.7x | 3.5 |
| Recycler (empty slots) | maxed | 97.7% | 9.97 | 100.0% | 0.0% | 2.00x | 9.6x | 2.6 |
| Twin Core stacking | maxed | 96.2% | 9.98 | 100.0% | 0.0% | 1.84x | 39.6x | 5.1 |
| Resonator+Critical | maxed | 97.0% | 9.99 | 100.0% | 0.0% | 2.36x | 10.7x | 3.6 |
| smart (projection) | maxed | 98.1% | 9.97 | 100.0% | 0.0% | 2.57x | 11.0x | 4.4 |

Reading: smart 76% (no upgrades) / 98% (maxed); random rarely wins (0.8%) but clears cycles 1–4 in 96%
of runs; all six themed strategies win 38–58% (≥45× random) with none dominating (spread 1.5×);
greedy flat never wins, so multipliers/synergies are required; cycle-2 failure is 0% everywhere;
Twin Core builds reach 11.9× the cycle-10 target without upgrades and ~40× with them. Typical
smart builds mix Superconductors, Singularity, Overclock, Resonator and Capacitor. Endless is short
(×1.4 per cycle outgrows saturated builds), which keeps it a bonus rather than the main game.
Maxed upgrades (134 RP, ~9 wins) make most strategies near-certain wins; that is intended as the
long-term reward, and endless depth is where maxed builds still differ.
