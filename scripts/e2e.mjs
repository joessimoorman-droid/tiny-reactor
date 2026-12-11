/**
 * End-to-end check of the UI in a real browser. Not part of the shipped app or package.json deps.
 *
 *   npm run dev            # in one terminal (or set E2E_URL to another server)
 *   node scripts/e2e.mjs   # needs Playwright (global install is fine) and Chrome
 *
 * Uses the dev-only hook window.__tinyReactor (run state + simulation bots) and ?seed= for determinism.
 * Screenshots go to E2E_SHOTS (default /tmp/tiny-reactor-shots).
 */
import { mkdirSync } from 'node:fs';

const URL = process.env.E2E_URL ?? 'http://localhost:5173/';
const SHOTS = process.env.E2E_SHOTS ?? '/tmp/tiny-reactor-shots';
mkdirSync(SHOTS, { recursive: true });

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch {
    return await import('/opt/node22/lib/node_modules/playwright/index.mjs');
  }
}
const { chromium } = await loadPlaywright();

const failures = [];
const log = (...a) => console.log('·', ...a);
function check(cond, msg) {
  if (cond) console.log('  ok', msg);
  else {
    console.log('  FAIL', msg);
    failures.push(msg);
  }
}

const SAVE_KEY = 'tiny-reactor/save/v1';
const consoleErrors = [];

async function newPage(browser, viewport, opts = {}) {
  const context = await browser.newContext({ viewport, ...opts });
  const page = await context.newPage();
  page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  return page;
}

const run = (page) => page.evaluate(() => window.__tinyReactor.run?.() ?? null);
const save = (page) => page.evaluate(() => window.__tinyReactor.save());
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });

async function waitHook(page) {
  await page.waitForFunction(() => window.__tinyReactor?.bots && window.__tinyReactor?.game);
}

async function waitPhase(page, phases, timeout = 90_000) {
  await page.waitForFunction((ph) => ph.includes(window.__tinyReactor.run?.()?.phase), phases, { timeout });
  return run(page);
}

async function dismissHints(page) {
  while (await page.locator('[data-action=dismiss-hint]').count()) {
    await page.click('[data-action=dismiss-hint]');
  }
}

/** Plays one offer with the smart bot, through the real UI. Returns what was done. */
async function botOffer(page, { forceReplace = false, forceReroll = false } = {}) {
  const s = await run(page);
  if (forceReroll && s.rerollsLeft > 0) {
    await page.click('[data-action=reroll]');
    return 'reroll';
  }
  let d = await page.evaluate(() => {
    const h = window.__tinyReactor;
    return h.bots.smartBot.decide(h.run(), h.game.createRng(1));
  });
  const full = !s.slots.includes(null);
  if (forceReplace && full) {
    // Replace the slot whose loss hurts least with the best card for it.
    d = await page.evaluate(() => {
      const { game } = window.__tinyReactor;
      const st = window.__tinyReactor.run();
      let best = null;
      st.offer.forEach((id, index) =>
        st.slots.forEach((_, slot) => {
          const slots = st.slots.map((m, i) => (i === slot ? id : m));
          const v = game.projectCycle(slots, st.config);
          if (!best || v > best.v) best = { kind: 'pick', index, slot, v };
        }),
      );
      return best;
    });
  }
  if (d.kind === 'reroll') {
    await page.click('[data-action=reroll]');
    return 'reroll';
  }
  if (d.kind === 'skip') {
    await page.click('[data-action=skip]');
    return 'skip';
  }
  const empty = s.slots.indexOf(null);
  const slot = d.slot ?? empty;
  if (slot === empty) {
    await page.click(`.offer [data-card="${d.index}"]`);
    return 'pick';
  }
  if (full) await page.click(`.offer [data-card="${d.index}"]`);
  else await page.locator('.offer .card').nth(d.index).locator('.card-alt').click();
  await page.waitForSelector('.offer .slots.selecting');
  await page.click(`.offer .slots.selecting [data-slot="${slot}"]`);
  return 'replace';
}

/** Plays with the bot until the phase is one of `until`. */
async function playUntil(page, until, opts = {}) {
  const stats = { pick: 0, replace: 0, skip: 0, reroll: 0, legendaryShot: false };
  for (;;) {
    const s = await waitPhase(page, ['offer', ...until], 180_000);
    if (until.includes(s.phase)) return { s, stats };
    await dismissHints(page);
    await page.waitForTimeout(150);
    if (opts.onOffer) await opts.onOffer(s, stats);
    const did = await botOffer(page, {
      forceReplace: opts.forceReplace && stats.replace === 0,
      forceReroll: opts.forceReroll && stats.reroll === 0,
    });
    stats[did]++;
    if (did === 'reroll') await page.waitForTimeout(400);
    else await page.waitForFunction(() => window.__tinyReactor.run().phase !== 'offer' || false, null, { timeout: 5000 }).catch(() => {});
  }
}

const browser = await chromium.launch({ channel: 'chrome' });
const t0 = Date.now();

// ---------------------------------------------------------------- desktop
{
  const page = await newPage(browser, { width: 1440, height: 900 });
  await page.goto(`${URL}?seed=1001`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitHook(page);
  await shot(page, 'desktop-title');

  log('start run + tutorial');
  await page.click('[data-action=play]');
  let s = await waitPhase(page, ['running']);
  check(s.cycle === 1 && s.slots.length === 6, 'run starts at cycle 1 with 6 slots');
  check(await page.locator('.hint-reactor').isVisible(), 'first tutorial hint shown');
  await page.click('[data-action=dismiss-hint]');
  check((await save(page)).hintsSeen.includes('reactor'), 'dismissed hint saved');

  log('pause');
  await page.keyboard.press('Space');
  const pausedAt = (await run(page)).tick;
  await page.waitForTimeout(1600);
  check((await run(page)).tick === pausedAt, 'space pauses the simulation');
  check(await page.locator('.paused-veil').isVisible(), 'paused overlay visible');
  await page.click('[data-action=pause]');
  await page.waitForTimeout(1300);
  check((await run(page)).tick > pausedAt, 'pause button resumes');

  log('auto-pause on hidden tab, no catch-up');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hiddenAt = (await run(page)).tick;
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(300);
  check((await run(page)).tick === hiddenAt, 'hidden time is not simulated or caught up');
  check(await page.getByText('Paused while you were away').isVisible(), 'auto-pause message');
  await page.keyboard.press('Space');

  log('speed 3x');
  await page.click('[data-speed="3"]');
  const before = await run(page);
  await page.waitForTimeout(1000);
  const after = await run(page);
  const gained = after.phase === 'running' && after.cycle === before.cycle ? after.tick - before.tick : 99;
  check(gained >= 3, `3x runs ≥3 ticks per second (got ${gained})`);
  check((await page.getAttribute('[data-speed="3"]', 'aria-pressed')) === 'true', '3x button pressed');

  log('run 1: skip everything → defeat');
  s = await waitPhase(page, ['offer']);
  await page.waitForTimeout(700);
  await shot(page, 'desktop-offer');
  check((await page.locator('.offer .card').count()) === 3, 'offer shows 3 cards');
  check(await page.locator('.hint-modules').isVisible(), 'second tutorial hint on first offer');
  await dismissHints(page);
  await page.keyboard.press('s');
  s = await waitPhase(page, ['offer', 'over']);
  while (s.phase === 'offer') {
    await page.click('[data-action=skip]');
    s = await waitPhase(page, ['offer', 'over']);
  }
  check(s.outcome === 'defeat' && s.cycle === 3, `defeat at cycle 3 when skipping (cycle ${s.cycle})`);
  await page.waitForTimeout(1600);
  await shot(page, 'desktop-defeat');
  check((await page.textContent('[data-testid=rp-earned]')).includes('+2 RP'), 'defeat screen shows +2 RP');
  check((await save(page)).rp === 2, 'RP recorded once (2)');

  log('instant restart');
  await page.click('[data-action=restart]');
  s = await waitPhase(page, ['running']);
  check(s.cycle === 1 && s.tick <= 2, 'restart starts a fresh run immediately');

  log('abandon needs confirmation');
  await page.click('[data-action=abandon]');
  check(await page.locator('.confirm').isVisible(), 'confirm dialog shown');
  await page.click('[data-action=cancel-abandon]');
  check((await run(page)).phase === 'running' && !(await page.locator('.confirm').count()), 'cancel keeps the run');
  await page.click('[data-action=abandon]');
  await page.click('[data-action=confirm-abandon]');
  s = await waitPhase(page, ['over']);
  check(s.outcome === 'defeat', 'abandon counts as defeat');
  check((await save(page)).stats.totalRuns === 2, 'abandon recorded as a run');

  log('stats + persistence across reload');
  await page.click('[data-action=title]');
  await page.click('[data-action=stats]');
  check((await page.textContent('.stat-tiles')).includes('Total runs2'), 'stats show 2 runs');
  await page.reload();
  await waitHook(page);
  check((await save(page)).stats.totalRuns === 2 && (await save(page)).rp === 2, 'save persists across reload');

  log('research purchases');
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.rp = 200; // debug grant for the e2e: enough to max everything (134 RP)
    localStorage.setItem(key, JSON.stringify(s));
  }, SAVE_KEY);
  await page.reload();
  await waitHook(page);
  await page.click('[data-action=research]');
  check((await page.textContent('[data-testid=rp-balance]')).includes('200'), 'RP balance shown');
  for (const id of ['ignition', 'reroll', 'luck', 'precharge', 'seventhSlot']) {
    const btn = page.locator(`[data-upgrade=${id}] button`);
    while (await btn.isEnabled()) await btn.click();
  }
  check((await page.textContent('[data-testid=level-ignition]')).trim() === '3/3', 'ignition maxed');
  check((await page.textContent('[data-testid=level-seventhSlot]')).trim() === '1/1', 'seventh slot bought');
  check((await save(page)).rp === 66, 'RP after buying everything = 66');
  await shot(page, 'desktop-research');
  await page.reload();
  await waitHook(page);
  const sv = await save(page);
  check(sv.upgrades.luck === 3 && sv.upgrades.seventhSlot === 1 && sv.rp === 66, 'upgrades persist across reload');

  log('run 3: smart bot at 3x → victory, with reroll + replace');
  await page.click('[data-action=play]');
  s = await waitPhase(page, ['running']);
  check(s.slots.length === 7 && s.rerollsLeft === 1, 'upgrades applied: 7 slots, 1 reroll');
  check((await page.locator('.slot-bar .slot').count()) === 7, '7 slots rendered');
  await page.click('[data-speed="3"]');
  let gameShot = false;
  const res = await playUntil(page, ['victory', 'over'], {
    forceReplace: true,
    forceReroll: true,
    async onOffer(st, stats) {
      if (!stats.legendaryShot && st.offer.some((id) => ['echo', 'singularity'].includes(id))) {
        stats.legendaryShot = true;
        await page.waitForTimeout(1300);
        await shot(page, 'desktop-offer-legendary');
      }
      if (!st.slots.includes(null) && !stats.replaceShot) {
        stats.replaceShot = true;
        const card = page.locator('.offer [data-card="0"]');
        await card.click();
        await page.waitForSelector('.offer .slots.selecting');
        await shot(page, 'desktop-replace');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.offer .cards');
      }
      if (st.cycle >= 8 && !gameShot) {
        gameShot = true;
        // Next cycle: grab a mid-cycle frame with modules installed.
        setTimeout(() => dismissHints(page).then(() => shot(page, 'desktop-game')).catch(() => {}), 1500);
      }
    },
  });
  s = res.s;
  log('bot actions', JSON.stringify(res.stats));
  check(res.stats.reroll >= 1, 'reroll exercised');
  check(res.stats.replace >= 1, 'replace-slot exercised');
  check(s.phase === 'victory', `victory reached (phase ${s.phase}, cycle ${s.cycle})`);
  if (s.phase === 'victory') {
    await page.waitForTimeout(1500);
    await shot(page, 'desktop-victory');
    log('endless');
    const rpBefore = (await save(page)).rp;
    await page.click('[data-action=endless]');
    const e = await playUntil(page, ['over']);
    check(e.s.outcome === 'victory' && e.s.cycle > 10, `endless ends as victory (cycle ${e.s.cycle})`);
    const rpAfter = (await save(page)).rp;
    check(rpAfter - rpBefore === 15 + (e.s.cycle - 11), `RP for victory + endless (${rpAfter - rpBefore})`);
    await page.waitForTimeout(1500);
    await shot(page, 'desktop-endless-over');
    const st = (await save(page)).stats;
    check(st.victories === 1 && st.highestCycle === e.s.cycle && st.highestTick > 0, 'stats updated after victory');
  }
  await page.context().close();
}

// ---------------------------------------------------------------- mobile
{
  const page = await newPage(browser, { width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await page.goto(`${URL}?seed=2024`);
  await page.evaluate((key) => {
    localStorage.clear();
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        rp: 9,
        upgrades: { ignition: 3, reroll: 1, luck: 3, precharge: 3, seventhSlot: 0 },
        stats: { totalRuns: 4, victories: 1, highestCycle: 10, highestTick: 512, highestCycleEnergy: 1800, totalRpEarned: 40 },
        hintsSeen: ['reactor', 'modules', 'slots'],
      }),
    );
  }, SAVE_KEY);
  await page.reload();
  await waitHook(page);
  await shot(page, 'mobile-title');
  await page.click('[data-action=research]');
  await shot(page, 'mobile-research');
  await page.click('[data-action=back]');
  await page.click('[data-action=play]');
  await page.waitForTimeout(1200);
  const started = await run(page);
  await page.click('[aria-label^="Back to title"]');
  check((await page.textContent('[data-action=play]')).includes('Continue run'), 'title offers Continue run');
  await page.reload();
  await waitHook(page);
  await page.click('[data-action=play]');
  const resumed = await run(page);
  check(resumed.seed === started.seed && resumed.tick >= started.tick, 'active run survives title + reload');
  await page.click('[data-speed="3"]');
  let shotGame = false;
  let tapped = false;
  const res = await playUntil(page, ['victory', 'over'], {
    forceReplace: true,
    async onOffer(st, stats) {
      if (st.cycle === 1) {
        await page.waitForTimeout(700);
        await shot(page, 'mobile-offer');
      }
      if (!st.slots.includes(null) && !stats.replaceShot) {
        stats.replaceShot = true;
        await page.click('.offer [data-card="0"]');
        await page.waitForSelector('.offer .slots.selecting');
        await shot(page, 'mobile-replace');
        await page.click('.offer-actions .btn');
      }
      if (st.cycle === 5 && !shotGame) {
        shotGame = true;
        setTimeout(() => shot(page, 'mobile-game').catch(() => {}), 2000);
      }
      if (st.cycle === 3 && !tapped) {
        tapped = true;
        // Tap a filled slot on the main screen after this offer: tooltip should open.
        setTimeout(async () => {
          try {
            await page.tap('.slot-bar .slot.filled');
            await page.waitForSelector('.tip', { timeout: 1500 });
            check(true, 'tap opens a module tooltip');
            await shot(page, 'mobile-tooltip');
            await page.tap('.energy');
          } catch {
            check(false, 'tap opens a module tooltip');
          }
        }, 600);
      }
    },
  });
  check(res.s.phase === 'victory', `mobile run reaches victory (${res.s.phase} at cycle ${res.s.cycle})`);
  await page.waitForTimeout(1500);
  await shot(page, res.s.phase === 'victory' ? 'mobile-victory' : 'mobile-defeat');
  if (res.s.phase === 'victory') {
    await page.click('[data-action=new-run]');
    const s = await waitPhase(page, ['running']);
    check(s.cycle === 1, 'New run from victory starts a fresh run');
    check((await save(page)).stats.victories === 2, 'victory recorded on New run');
    // Lose quickly for the mobile defeat screen.
    await page.click('[data-action=abandon]');
    await page.click('[data-action=confirm-abandon]');
    await waitPhase(page, ['over']);
    await page.waitForTimeout(1600);
    await shot(page, 'mobile-defeat');
  }
  await page.context().close();
}

// ---------------------------------------------------------------- reduced motion smoke test
{
  const page = await newPage(browser, { width: 1024, height: 700 }, { reducedMotion: 'reduce' });
  await page.goto(`${URL}?seed=5`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitHook(page);
  await page.click('[data-action=play]');
  await dismissHints(page);
  await page.click('[data-speed="3"]');
  await waitPhase(page, ['offer']);
  await page.waitForTimeout(500);
  await shot(page, 'reduced-motion-offer');
  check(true, 'reduced-motion run reaches the first offer');
  await page.context().close();
}

await browser.close();
check(consoleErrors.length === 0, `no console errors${consoleErrors.length ? ': ' + consoleErrors.join(' | ') : ''}`);
console.log(`\n${failures.length ? `${failures.length} FAILED` : 'ALL PASSED'} in ${Math.round((Date.now() - t0) / 1000)}s · screenshots in ${SHOTS}`);
process.exit(failures.length ? 1 : 0);
