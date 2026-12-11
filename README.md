# Tiny Reactor

A small incremental roguelike that runs entirely in the browser. You tend a miniature reactor that
produces energy on its own. Each 20-second cycle has an energy target; between cycles you install one
of three modules, building synergies across a handful of slots. Clear cycle 10 to win, then push on in
endless mode or start over. Every run, won or lost, earns Research Points for permanent upgrades.

Built with React + TypeScript + Vite, plain CSS, no backend. Progress is saved to `localStorage`.

## Launch

```bash
npm install
npm run dev        # http://localhost:5173
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm test` | Unit tests (Vitest): game logic in `src/game`, UI helpers in `src/ui` |
| `npx tsc --noEmit` | Type check |
| `npm run build` | Type check + production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run sim [runs]` | Balance simulation with bot strategies (see `DESIGN.md`) |
| `node scripts/e2e.mjs` | Browser end-to-end check against a running `npm run dev` (needs Playwright and Chrome installed; not a project dependency). Set `E2E_URL` / `E2E_SHOTS` to override the URL and screenshot folder. |

In development only, `?seed=123` makes runs deterministic and `window.__tinyReactor` exposes the run
state for the e2e script. Neither exists in production builds.

## Rules in short

- A cycle lasts 20 seconds (1 tick = 1 second at 1x). Reach the target before it ends or the run is over.
  Energy resets every cycle; modules stay. Once the target is secured, the rest of the cycle fast-forwards.
- Targets: 30, 40, 70, 110, 170, 260, 380, 560, 820, 1200. Endless mode then grows the target ×1.4 per cycle.
- After each cleared cycle choose 1 of 3 modules (or skip). With full slots, pick which module to replace.
  Every offer contains at least one module that raises base production.
- Production order each tick: base → additive % bonuses → Overclock / Twin Core → Capacitor & crits → Echo → Singularity.
- Research Points: 1 per cleared cycle, +5 for a victory, +1 per endless cycle. Abandoning counts as a defeat
  but keeps the RP for cleared cycles.
- Research: Ignition (+1 base), Reroll (one free offer reroll), Lucky Lattice (better rarity odds),
  Pre-charge (+15 starting energy per cycle), Seventh Slot.

## Modules

| Module | Rarity | Effect |
|---|---|---|
| Generator | Common | +2 base production per copy |
| Superconductor | Common | +4 base production per copy |
| Battery | Common | +30 energy at the start of every cycle per copy |
| Recycler | Common | +4 base production per empty slot, per copy |
| Converter | Common | Base production grows +0.2 every second (resets each cycle), per copy |
| Overclock | Rare | ×1.5 production; copies multiply |
| Amplifier | Rare | +60% production per installed Generator, per copy |
| Capacitor | Rare | Every 5th second ×(1 + 4 × copies) |
| Accelerator | Rare | +6% production per elapsed second of the cycle, per copy |
| Resonator | Rare | +15% production per installed module (itself included), per copy |
| Twin Core | Rare | Each copy ×(1 + 0.4 × other Twin Cores): 2 = ×1.96, 3 = ×5.83, 4 = ×23.4 |
| Critical Core | Rare | Chance each second to produce ×3: 20%, 36%, 49% … with more copies |
| Echo Core | Legendary | Every 5th second's final output is produced again once per copy |
| Singularity | Legendary | ×2 all production, applied last; copies multiply |

The in-game tooltips and the How to play screen show the exact stacking rules.

## Controls

| Input | Action |
|---|---|
| Space | Pause / resume |
| F | Toggle speed 1x / 3x |
| 1 / 2 / 3 | Pick an upgrade card |
| S | Skip the offer |
| R | Reroll the offer (when available); restart after a run ends |
| Esc | Back out of slot selection / close the abandon dialog |
| Hover or tap a module | Show its exact rules |

The game pauses automatically when the tab is hidden and never simulates the time you were away.
A run in progress is kept if you go back to the title screen or reload the page.

## Project layout

- `src/game/` pure game logic (no React): modules, production, offers, run state machine, progression, persistence.
- `src/ui/` React components and CSS; `src/ui/format.ts` and `src/ui/runStorage.ts` are tested pure helpers.
- `src/sim/` balance simulation. `DESIGN.md` records rules and the balancing log.
- `scripts/e2e.mjs` browser end-to-end check; `screenshots/` sample screenshots.
