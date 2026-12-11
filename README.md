# Tiny Reactor

A small incremental roguelike that runs entirely in the browser. You tend a miniature reactor that
produces energy on its own. Each 20-second stage has a power demand from the town it supplies; between stages you install
or upgrade one of three cores, building category synergies across a handful of slots, and every
fourth stage you pick a perk. Clear stage 20 to win, then push on in endless mode or start over. Every run, won or lost, earns Research Points for permanent upgrades.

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
| `npm run sim [runs] [bot] [none\|maxed]` | Balance simulation with bot strategies (see `DESIGN.md`) |
| `npm run sim:curve [bot] [runs]` | Per-stage balance curve for one bot |
| `node scripts/e2e.mjs` | Browser end-to-end check against a running `npm run dev` (needs Playwright and Chrome installed; not a project dependency). Set `E2E_URL` / `E2E_SHOTS` to override the URL and screenshot folder. |

In development only, `?seed=123` makes runs deterministic and `window.__tinyReactor` exposes the run
state for the e2e script. Neither exists in production builds.

## Rules in short

- A small nuclear reactor powers a growing town. Each stage lasts 20 seconds (1 tick = 1 second at 1x);
  reach the town's power demand before it ends or the run is over. Energy resets every stage; cores stay.
  Once the demand is met, the rest of the stage fast-forwards.
- 20 stages. Demand: 30, 40, 50, 80, 125, 190, 280, 400, 560, 780, 1050, 1400, 1850, 2400, 3100, 3900,
  4900, 6100, 7600, 9500. Endless mode then grows the demand ×1.4 per stage.
- After each cleared stage choose 1 of 3 cores (or skip): drop it on an empty slot to install a copy, on the
  same core to upgrade it (5 upgrades per core, level 1–6), or on a different core to replace it.
  Every offer contains at least one core that raises base production.
- 24 cores in 5 categories (Fission, Control, Pulse, Grid, Exotic). Two, four or six cores of one
  category unlock that category's set bonus.
- Every 4 stages (4, 8, 12, 16, then every 4 in endless) pick 1 of 3 run-long perks.
- Production order each second: base → additive % bonuses → steady multipliers → pulse, crits & coils →
  Echo → Singularity. Exact rules: `DESIGN.md`.
- Research Points: 1 per cleared stage, +10 for a victory, +1 per endless stage. Research covers the reactor
  (Ignition, Reroll, Lucky Lattice, Pre-charge, Seventh Slot), perks (Perk Library, Perk Scout), core unlocks
  (Thorium Reserve, Smart Grid, Resonant Cavity, Chain Reaction) and category masteries. Saves from v1 are
  migrated with all RP, stats and research kept.

The in-game tooltips and the How to play screen state each core's rule and per-level step; How to play
also lists every perk and marks the cores and perks that still need research.

## Controls

| Input | Action |
|---|---|
| Drag a core card onto a slot | Mouse, pen or touch. While dragging, every slot shows what the drop does: **Upgrade** (same core, level shown), **Install** (empty slot), **Replace** (different core) or **Max level** (not allowed) |
| Tap a card, then tap a slot | Same as dragging. Tapping the selected card again installs it in the first empty slot |
| Replace | Needs a second tap on the slot to confirm; Esc or Cancel backs out |
| 1 – 4 | Select an offer card (press it again to install in an empty slot) · pick a perk |
| Space | Pause / resume |
| F | Toggle speed 1x / 3x |
| S | Skip the offer |
| R | Reroll the offer (when available); restart after a run ends |
| Esc | Cancel a card selection or replace / close the abandon dialog |
| Hover or tap a core, set or perk | Show its exact rules, current level and current effect |

The game pauses automatically when the tab is hidden and never simulates the time you were away.
A run in progress is kept if you go back to the title screen or reload the page.

## The screen

- **Background**: the town your reactor powers. It grows with the stage (a few houses at stage 1, a town
  mid-run, a city of towers by stage 20, still growing in endless); windows light up as your energy
  approaches the demand, the whole city is lit once the demand is met, and it goes dark on a blackout.
- **Left**: stage timer, the demand, the stage track (perk stages outlined), active set bonuses with the
  next tier, and the perks you own.
- **Centre**: energy, energy/s and the reactor; **right**: the current production breakdown.
- The UI never shows forecasts: cards and slots state rules and the current state only.

## Project layout

- `src/game/` pure game logic (no React): cores, set bonuses, perks, production, offers, run state machine, progression, persistence.
- `src/ui/` React components and CSS; `src/ui/format.ts`, `src/ui/city.ts` (deterministic skyline layout) and `src/ui/runStorage.ts` are tested pure helpers.
- `src/sim/` balance simulation. `DESIGN.md` records rules and the balancing log.
- `scripts/e2e.mjs` browser end-to-end check; `screenshots/` sample screenshots.
