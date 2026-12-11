# Tiny Reactor — Design decisions

This file records how the spec and the player's feedback were settled. All numbers come from
`src/game` (cores.ts, sets.ts, perks.ts, offers.ts, run.ts, progression.ts); balancing changes are
recorded in the "Balancing log" at the bottom. "Cycle" in code identifiers means "stage" in the game.

## Theme (v2)
A small nuclear reactor powers a growing town. The stage target is the town's power **Demand**.
The background is a skyline that grows with the stage (a few houses at stage 1 → town → city with
towers by stage 20); lights switch on as energy approaches the demand and go dark on defeat. Built
with SVG/CSS, subtle enough to keep the HUD readable. Modules are now **cores**.

## Player feedback (v2) and how each point was settled
1. **No calculation examples / forecasts.** No predictive numbers anywhere: no card, skip, slot or
   HUD forecasts and no `projectCycle` in the game API (the bots keep their own expected-value
   projection in `src/sim/project.ts`). Card and tooltip text states the rule and the per-level
   step plainly ("×1.5 production … Each upgrade level: +0.25 to its multiplier. Copies multiply
   together."), never worked examples like "2 = ×4" (enforced by a test). The UI keeps showing the
   *current* state: energy, energy/s, the current breakdown and active set bonuses.
2. **Core upgrades.** Every installed core has a level 1–6 (5 upgrades). See "Cores and levels".
3. **More cores, categories, set bonuses.** 24 cores in 5 categories with set bonuses at 2/4/6.
4. **20 stages.** Victory after stage 20, then endless.
5. **Perks every 4 stages.** After the core pick on stages 4, 8, 12, 16 (and 20, 24, … in endless).
6. **More research.** Perk Library, Perk Scout, four core unlocks, five category masteries.
7. **Rebrand.** See "Theme". (UI work; the game layer only renamed text.)

Player's message (verbatim):
1. Get rid of all the calculation examples. It makes the game too trivial. Instead of making a decision, I just press the one that gives me the most.
2. I should be able to upgrade existing cores. When dragging a duplicate core onto another, it will upgrade that one, and make its effect stronger. Every card should be able to be upgraded 5 times.
3. More different cores, and give cores categories, and give those categories extra buffs if you have multiple.
4. Increase the amount of stages to 20.
5. Add a choice of Perks every 4 stages.
6. Add more research points upgrades, for the perks, buffs, and specific cores.
7. Rebrand the game a little bit so it's about a nuclear reactor that has to power and ever increasing town/city. I want that to be visible in the background.

## UI (v2)
- **Offer**: cards are dragged onto slots with pointer events (mouse, pen, touch; no DnD library), or
  tapped and then a slot tapped. While a card is held or selected, each slot shows its
  `placementOptions()` result: Upgrade (with the level it reaches), Install, Replace, Max level (disabled).
  Tapping the selected card again (or pressing its number again) installs it in the first empty slot.
  Replace needs a confirming second tap. No forecasts anywhere; cards show the rule, the category and
  which levels of that core are already installed.
- **Levels**: 5 pips per installed core (slots, tooltips); an upgrade plays a level-up burst on the slot.
- **Sets**: a compact panel lists every category with at least one core: count dots (tiers at 2/4/6),
  the active bonus and the next tier; the full tier list is in its tooltip. Category glyph/colour is a
  small accent on slots, cards and reactor nodes; rarity keeps the badge colour.
- **Perks**: their own pick screen (diamond emblems, keyboard 1–4, no skip) and a compact list in play.
- **City**: `src/ui/city.ts` builds a deterministic skyline per stage (lots grow outward from the plant;
  buildings never shrink or vanish), emitted as a few SVG paths with windows split into 10 light
  buckets. Light = 8% + 92% × energy/demand while a stage runs, full once the demand is met and between
  stages, 0 on defeat; victory adds a warm glow. On desktop the ground sits just above the slot bar; on
  narrow screens the skyline sits behind the reactor area.

## Timing
- 1 tick = 1 second of game time at 1x. A stage is 20 ticks (~20 s; a 20-stage run ≈ 7–8 min).
- Energy reaches the target → stage is **secured** (celebration), but the stage keeps running to
  tick 20. Remaining ticks after securing run at 4x the current speed.
- Stage ends at tick 20: success if energy ≥ target, else the run is over (defeat).
- Core, perk and victory choices pause the simulation. Tab hidden → auto pause. Speeds 1x / 3x.
- Real time → ticks: `ticksForElapsed(carryMs, elapsedMs, speed, secured)` returns whole ticks plus a
  carried remainder; speed 0 = paused; at most 5 ticks per call (excess catch-up dropped).

## Cores and levels
- A slot holds `{ id, level } | null`. Installing = level 1. Each core can be upgraded 5 times
  (level 6 max). A core's main value at level L is `base + perLevel × (L − 1)` (`coreValue`).
- Offer card placement (`placementFor` / `chooseOffer(state, card, slot)`):
  - empty slot → **install** a separate copy at level 1 (duplicates allowed and stack);
  - same core below level 6 → **upgrade** it by one level (no slot used);
  - same core at level 6 → **maxed**, not allowed (drop target disabled);
  - a different core → **replace** it (the old core and its levels are lost; the new one is level 1).
  Without a slot index, the first empty slot is used; with all slots full a slot is required.
- Upgrades are deliberately weaker per pick than a new copy for most cores (typically +50% of the
  level-1 value per level, up to +100% for Fission rods) but cost no slot; copies take a slot but
  count for set bonuses, Resonator, Substation, Twin Core etc. Simulation: an upgrade-preferring
  smart bot and a copy-preferring smart bot both win, and the plain smart bot that mixes both is best.
- Set bonuses count installed copies of a category (each slot counts 1; levels do not count).

### Core list (24)
Levels: value at level 1, then "+step per level". Locked cores need a research unlock.

| Core (`id`) | Category | Rarity | Rule | Per level |
|---|---|---|---|---|
| Fuel Rod (`generator`) | Fission | common | +2 base/s | +1.5 |
| Enriched Rod (`superconductor`) | Fission | common | +4 base/s | +3 |
| Breeder Rod (`converter`) | Fission | common | base/s grows +0.2 every elapsed second (resets per stage) | +0.15 |
| Thorium Reserve (`thorium`) | Fission | rare, locked | +0.5 base/s × stage number | +0.35 |
| Control Rods (`controlRods`) | Control | common | +35% production (additive) | +20% |
| Turbine (`overclock`) | Control | rare | ×1.5 production; copies multiply | +0.25 to the factor |
| Neutron Reflector (`amplifier`) | Control | rare | +60% per installed Fuel Rod (additive) | +30% |
| Heat Exchanger (`accelerator`) | Control | rare | +6% per elapsed second (additive) | +3% |
| Surge Tank (`surge`) | Pulse | common | +1.5 base/s per installed Pulse core (itself included) | +0.5 |
| Capacitor Bank (`capacitor`) | Pulse | rare | pulse seconds +300% (copies add into one bonus) | +100% |
| Flux Pump (`flux`) | Pulse | rare | +15% per pulse second already passed this stage (additive) | +7.5% |
| Echo Chamber (`echo`) | Pulse | legendary | pulse seconds produced 1 more time (after crits) | +0.4 repeats |
| Resonant Cavity (`cavity`) | Pulse | legendary, locked | pulses every 4th second instead of 5th; pulse seconds ×1.3 | +0.15 |
| Fuel Recycler (`recycler`) | Grid | common | +4 base/s per empty slot (each copy counts all) | +2 |
| Battery Bank (`battery`) | Grid | common | start each stage with 4 s worth of energy/s | +2 s |
| Resonator (`resonator`) | Grid | rare | +15% per installed core (additive) | +5% |
| Twin Core (`twin`) | Grid | rare | each copy ×(1 + 0.5 × other Twin Cores); nothing alone | +0.15 |
| Substation (`substation`) | Grid | rare | +0.8 base/s per level of every installed core | +0.4 |
| Smart Grid (`smartGrid`) | Grid | rare, locked | +20% per different category installed (additive) | +10% |
| Uncertainty Coil (`coil`) | Exotic | common | each second ×random(1 … 1.5); copies roll separately | +0.25 range |
| Critical Core (`critical`) | Exotic | rare | 20% crit chance; chances combine 1 − Π(1 − c) | +5% |
| Cherenkov Lens (`lens`) | Exotic | rare | +1.5 crit multiplier, +5% crit chance (not level-scaled) | +0.5 mult |
| Singularity (`singularity`) | Exotic | legendary | ×2 all production, applied last | +0.5 |
| Chain Reaction (`chain`) | Exotic | legendary, locked | every crit this stage: +10% production (additive) | +5% |

v1 ids are kept; v1 names were rebranded (Generator → Fuel Rod, Superconductor → Enriched Rod,
Converter → Breeder Rod, Overclock → Turbine, Amplifier → Neutron Reflector, Accelerator → Heat
Exchanger, Capacitor → Capacitor Bank, Echo Core → Echo Chamber, Recycler → Fuel Recycler,
Battery → Battery Bank). Battery Bank changed from "+30 energy" to "seconds' worth of energy/s"
so it stays relevant at 20-stage targets.

### Categories and set bonuses
Count = installed cores of the category (copies count, levels do not), +1 per category present with
the Cross-Linking perk. Only the highest reached tier applies. Category Mastery research multiplies
the bonus value by (1 + 0.2 × level). `setBonusStatus(slots, perks, mastery)` returns, per category,
the count, active tier/value/text and the next tier (count + text) for the UI.

| Category | Style | Set bonus | 2 cores | 4 cores | 6 cores |
|---|---|---|---|---|---|
| Fission | flat base | Critical Mass: Fission cores' base +% | +80% | +180% | +320% |
| Control | steady % and ×| Steady State: steady multiplier | ×1.3 | ×1.8 | ×3 |
| Pulse | pulse seconds | Resonance: pulse seconds × | ×1.25 | ×1.7 | ×2.5 |
| Grid | slots/structure | Interconnect: +% per installed core | +12% | +20% | +32% |
| Exotic | chance/crits | Quantum Luck: crit chance / crit multiplier | +8% / +0.8 | +16% / +1.6 | +25% / +2.5 |

## Production per second (fixed calculation order)
Let t = 1..20 be the second within the stage, `pulseEvery` = 5 (4 with a Resonant Cavity), and
"pulse second" = t divisible by `pulseEvery`.
1. **Base** = reactor (2 + Ignition) + Fuel Rods + Enriched Rods + Breeder Rods × (t − 1)
   + Thorium × stage + Surge Tanks × Pulse cores + Fuel Recyclers × empty slots + Substations ×
   total core levels; then **Fission set** adds its % of the Fission parts (Fuel, Enriched, Breeder,
   Thorium); then **Refined Fuel** perk adds 30% of everything above.
2. **Additive % bucket** (summed, applied as ×(1 + sum)): Control Rods, Neutron Reflector (× Fuel
   Rod copies), Heat Exchanger (× (t − 1)), Resonator (× installed cores), Smart Grid (× distinct
   categories), Flux Pump (× pulses already passed = ⌊(t − 1)/pulseEvery⌋), Chain Reaction (× crits
   so far this stage), Grid set (× installed cores), Momentum perk (3% × (t − 1)), Minimalism perk
   (15% × empty slots).
3. **Steady multipliers**: Turbines (product of each copy's factor), Twin Cores (product over copies
   of 1 + k_i × (n − 1)), Control set.
   → `preEvents` = base × (1 + additive) × steady.
4. **Tick events**: on pulse seconds × (1 + Σ Capacitor Banks) × Π(1 + Cavity) × Pulse set ×
   Harmonics; on every 10th second × Overpressure; then one crit roll (chance = 1 − Π(1 − c_i) +
   5% per Lens + Exotic set + Hot Spots, clamped to [0, 1]; multiplier = 3 + Σ Lens + 10 × Exotic
   set value + Hot Spots); then each Uncertainty Coil rolls ×(1 + range × U[0,1)).
5. **Echo**: on pulse seconds the result is produced (1 + Σ Echo repeats) times. Echoes never
   trigger anything else (no loops).
6. **Singularity**: × product of each Singularity's factor, applied last.
- Displayed energy/s (`rate`) = steps 1–3 × Singularity (steady rate without tick events).
- RNG is used only when needed (crit chance > 0, then one roll per Coil), so runs are deterministic
  per seed. Every intermediate is clamped by `safeNumber` (finite, ≥ 0); levels are clamped to 1..6.
- Stage start energy = (Pre-charge seconds + Battery Bank seconds + Warm Start 0.5 s × installed
  cores) × energy/s at second 1 of the stage.
- Breakdown API (`currentBreakdown(run)` / `computeBreakdown(ctx)`): `baseParts`, `additiveParts`,
  `multiplierParts` (incl. Singularity), `eventParts` (pulse sources, Overpressure, Echo that apply
  this second), `critChance`, `critMult`, `coilRanges`, `pulseEvery`, `isPulse`, `pulseMult`,
  `rate`, `sets`. Each part has `kind` ('reactor' | 'core' | 'set' | 'perk'), `source`, `label`, `value`.

## Offers
- After each cleared stage: 3 distinct cores (4 with Wide Catalogue), or skip. Each card rolls a
  rarity, then a uniform unlocked core of that rarity not already in the offer.
- Rarity weights after stage c: linear from 80/18/2 (c = 1) to 45/40/15 (c ≥ 16). Each luck level
  (Lucky Lattice research; Prospecting perk = +2) moves 6 points from common to rare (+4) and legendary (+2).
- Fairness: every offer contains a flat core (Fuel Rod, Enriched Rod, Breeder Rod, Thorium, Surge
  Tank, Substation; Fuel Recycler only while ≥ 2 slots are empty). Stage 2's target (40) equals the
  bare reactor's output, so any pick or a skip clears it; taking the flat card twice always clears
  stage 3 (tested).
- Rerolls: research rerolls last the whole run; Fresh Stock adds one free reroll per offer (used first).

## Perks
- After the core pick (or skip) on every stage divisible by 4 — 4, 8, 12, 16, and in endless 20
  (when entering endless), 24, 28, … — phase `'perk'`: choose 1 of 3 (4 with Perk Scout). No skip.
  Each perk once per run; if every unlocked perk is owned, the perk phase is skipped.
- Base pool (8): Hot Spots (+10% crit chance, +1 crit multiplier), Warm Start (0.5 s of energy per
  installed core at stage start), Fresh Stock (free reroll per offer), Refined Fuel (+30% base),
  Harmonics (pulse seconds ×1.5), Momentum (+3% per elapsed second), Prospecting (+2 luck),
  Minimalism (+15% per empty slot).
- Perk Library 1 adds Overpressure (every 10th second ×3), Wide Catalogue (4-card offers), Rapid
  Prototyping (upgrades +2 levels); level 2 adds Cross-Linking (+1 set count per present category),
  Expansion Bay (+1 slot now), Prefab Cores (new cores start at level 2).

## Run flow
- Run = stages 1–20. Targets: 30, 40, 50, 80, 125, 190, 280, 400, 560, 780, 1050, 1400, 1850,
  2400, 3100, 3900, 4900, 6100, 7600, 9500.
- Clearing stage 20 → `'victory'`: "New run" (`endRun`) or "Endless" (`enterEndless`: an offer, then a
  perk, then stage 21+). Endless target × 1.4 per stage after 20; ends on first failure (still a victory).
- Phases: `running` → (`offer` → [`perk`]) → `running` … → `victory` / `over`.
- Defeat offers instant restart; abandoning needs confirmation and counts as a defeat.

## Permanent progression (Research Points)
- RP at run end: 1 per cleared stage (1–20), +10 for victory, +1 per cleared endless stage
  (a winning run gives 30+). Abandoned runs still award cleared stages.
- Research (capped levels, cost per level), grouped for the UI:
  - Reactor: Ignition +1 base (5/10/20), Reroll one per run per level (6/25), Lucky Lattice (6/12/24),
    Pre-charge +1 s of energy/s at stage start (4/8/14), Seventh Slot (60).
  - Perks: Perk Library (15/40: +3 perks each), Perk Scout (30: 4 perk choices).
  - Cores: unlock Thorium Reserve (12), Smart Grid (18), Resonant Cavity (25), Chain Reaction (30).
  - Categories: Fission/Control/Pulse/Grid/Exotic Mastery (12/30 each: set bonus +20% per level).
- Everything maxed costs 574 RP (≈ 20 runs of a good player).
- Stats: total runs, victories, highest stage, highest single tick, highest stage energy, total RP.
- Saved to localStorage under `tiny-reactor/save/v1` with `version: 2`. **Migration v1 → v2** keeps
  RP, stats, dismissed hints and every v1 upgrade (all five still exist; levels clamped to the new
  caps); any removed upgrade or level above a lowered cap is refunded at its v1 cost (none currently).
  Unknown versions or corrupt data fall back to defaults field by field; loading never throws.
- The in-progress run is stored separately (UI, `tiny-reactor/run/v2`); runs from v1 (old key or old
  shape) are discarded on load.

## Tutorial
- First run only: three short hints (reactor & demand, core picks/upgrades, set bonuses & perks).

## Architecture
- `src/game/` pure TypeScript, no React: cores.ts (definitions, levels), sets.ts (categories, set
  bonuses), perks.ts, production.ts (calculation), offers.ts, run.ts (state machine), progression.ts,
  persistence.ts, timing.ts, rng.ts. RunState is JSON-safe.
- `src/ui/` React. `src/sim/` bots + `npm run sim [runs] [botFilter] [none|maxed]`.
- Tests: Vitest.

## Balancing log
Tool: `npm run sim [runsPerStrategy]` (fixed seeds). v2 bots (src/sim/bots.ts) use an expected-value
projection of the next stage (src/sim/project.ts): **smart** keeps the next stage safe (projection ≥
1.1 × next target) and otherwise maximises long-term potential (projection 4 stages ahead with empty
slots imagined as level-1 Fuel Rods), rerolling when skipping looks best; **smart, prefers upgrades**
takes the best safe upgrade whenever there is one; **smart, prefers copies** never upgrades unless
nothing else is safe; five **category focus** bots play smart but score cores of their category ×1.35
and never replace them; **random** picks a random card, upgrades a matching core half the time,
otherwise fills the first empty slot (random slot when full). Perks: smart projection with heuristics
for non-production perks (random bot: random perk). "Overkill@20" = stage-20 energy / target for wins.

### v2 (20 stages, levels, categories, perks)
1. **Starting values** (targets 30…15000, set bonuses ×1.5/2.5/4 for Pulse etc.): smart 49%,
   Pulse focus 74% while Fission focus 7% and others 15%; random lost by stage 3 in 17% of runs.
   Production saturated after ~stage 14 while targets grew ×1.3 per stage.
2. **Category bots made realistic** (smart with a ×1.35 theme bias instead of "theme card whenever
   safe"); random bot fills empty slots first. Pulse nerfed (Capacitor Bank 4 → 3 base; Resonance
   ×1.5/2.5/4 → ×1.3/1.8/3 → later ×1.25/1.7/2.5); Control set ×1.25/1.6/2.2 → ×1.3/1.8/3;
   Grid set +6/12/20% → +8/15/30%.
3. **Late targets flattened** (stage 20: 15000 → 9500, growth ≈ ×1.25 per stage late) and upgrades
   on multipliers made meaningful: Turbine +0.15 → +0.25 per level, Singularity +0.25 → +0.5,
   Twin Core +0.1 → +0.15, Coil +0.2 → +0.25. Smart 31% → 67%.
4. **Fission upgrades** +50% → +75–100% of the base value per level (Fuel Rod +1.5, Enriched Rod +3,
   Breeder Rod +0.15, Thorium +0.35); early targets eased (stage 3: 70 → 50, stage 4: 110 → 80):
   random clears stages 1–6 in 93% of runs (was 74%), stage ≤ 3 losses 1%; Fission focus 63%.
5. **Grid/Exotic/Pulse/Control fine-tuning**: Battery Bank 3 s → 4 s (+2 s per level), Substation
   0.6 → 0.8 (+0.4), Twin Core 0.4 → 0.5, Interconnect +12/20/32%, Quantum Luck 8/16/25%, Echo
   +0.5 → +0.4 per level, Surge Tank 2 (+1) → 1.5 (+0.5), Control Rods 30% (+15%) → 35% (+20%),
   Critical Mass +80/180/320%, Mastery +25% → +20% per level.

### Final numbers (1000 runs per row, `npm run sim 1000`)

| Strategy | Research | Win % | Avg stage | Clears 1–6 % | Loss ≤3 % | Overkill@20 median | Overkill@20 max | Avg endless (wins) | Upgrades / installs |
|---|---|---|---|---|---|---|---|---|---|
| random picks | none | 0.0% | 11.06 | 93.3% | 1.0% | 0.00x | 0.0x | 0.0 | 2.0 / 8.1 |
| Fission focus | none | 70.3% | 18.81 | 99.9% | 0.0% | 1.57x | 7.2x | 1.9 | 9.6 / 7.3 |
| Control focus | none | 68.7% | 18.88 | 99.7% | 0.0% | 1.73x | 6.4x | 2.4 | 8.6 / 7.7 |
| Pulse focus | none | 74.5% | 18.86 | 99.7% | 0.0% | 2.06x | 9.4x | 2.9 | 8.4 / 8.5 |
| Grid focus | none | 66.0% | 18.72 | 99.7% | 0.0% | 1.93x | 9.0x | 2.9 | 8.2 / 7.9 |
| Exotic focus | none | 74.8% | 18.41 | 97.7% | 0.1% | 2.05x | 9.5x | 3.0 | 8.9 / 7.7 |
| smart, prefers copies | none | 46.2% | 18.85 | 99.7% | 0.0% | 1.43x | 3.8x | 1.2 | 0.6 / 10.6 |
| smart, prefers upgrades | none | 66.0% | 18.34 | 99.6% | 0.0% | 1.65x | 9.1x | 3.0 | 9.2 / 7.6 |
| smart | none | 75.0% | 18.65 | 99.5% | 0.0% | 2.19x | 8.5x | 3.9 | 8.3 / 8.7 |
| random picks | maxed | 27.3% | 17.09 | 100.0% | 0.0% | 1.95x | 11.5x | 1.9 | 3.4 / 13.5 |
| Fission focus | maxed | 99.9% | 20.00 | 100.0% | 0.0% | 7.30x | 131.7x | 12.2 | 16.8 / 10.0 |
| Control focus | maxed | 97.7% | 19.86 | 100.0% | 0.0% | 8.17x | 1121.6x | 15.8 | 15.2 / 11.2 |
| Pulse focus | maxed | 97.9% | 19.87 | 99.9% | 0.0% | 9.66x | 189.9x | 16.0 | 15.8 / 11.8 |
| Grid focus | maxed | 99.4% | 19.96 | 100.0% | 0.0% | 8.31x | 949.5x | 14.2 | 14.6 / 11.4 |
| Exotic focus | maxed | 92.5% | 19.30 | 99.7% | 0.0% | 11.76x | 153.2x | 17.7 | 15.8 / 11.3 |
| smart, prefers copies | maxed | 97.0% | 19.80 | 99.9% | 0.0% | 8.85x | 398.3x | 12.1 | 0.5 / 16.9 |
| smart, prefers upgrades | maxed | 94.4% | 19.70 | 99.9% | 0.0% | 5.28x | 103.2x | 16.0 | 17.2 / 11.5 |
| smart | maxed | 96.6% | 19.78 | 100.0% | 0.0% | 9.89x | 255.2x | 20.3 | 16.0 / 14.0 |

Reading: the smart bot wins 75% without research and 97% with everything maxed; random never wins
without research but clears stages 1–6 in 93% of runs, and losses on stages ≤ 3 are 0% for every
non-random strategy (1% for random). The five category-focused strategies win 66–75% (spread 1.13×, none
above smart); the upgrade-preferring and copy-preferring variants win 66% and 46%, and the smart bot
that mixes both (≈8 upgrades and 9 installs per run) does best, so neither upgrading nor copying
strictly dominates. Strong builds reach 7–9× the stage-20 target without research and 100–1000×
with maxed research (Twin Core / Turbine compounding). Maxed research (574 RP ≈ 20 runs) makes most
runs wins with a ~8–10× median margin; endless (×1.4 per stage) is where maxed builds still differ.
Simulated stage length is unchanged (20 ticks ≈ 20 s; secured stages fast-forward).

### v1 (10 cycles) — historical
v1 used the same tool with 10 cycles, no levels, no categories and no perks. Summary of the v1 log:
cycle-2 target set to the bare reactor output (40); Twin Core made a compounding multiplier so
excellent builds could reach ~12× the final target; targets 30 … 1200; final v1 table: smart 76% /
98% (no / maxed research), random 0.8%, six themed bots 38–58%, cycle-2 failure 0%.
