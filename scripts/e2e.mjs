/**
 * End-to-end check of the UI in a real browser. Not part of the shipped app or package.json deps.
 *
 *   npm run dev            # in one terminal (or set E2E_URL to another server)
 *   node scripts/e2e.mjs   # needs Playwright (global install is fine) and Chrome
 *
 * Uses the dev-only hook window.__tinyReactor (run state, game API, simulation bots) and ?seed= for
 * determinism. The smart bot only *decides*; every action goes through the real UI (drag with the
 * mouse, taps on touch, clicks and keys). Screenshots go to E2E_SHOTS (default /tmp/tiny-reactor-shots).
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
const RUN_KEY = 'tiny-reactor/run/v2';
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
    await page.locator('[data-action=dismiss-hint]').first().click();
  }
}

/** Waits until the offer was resolved (phase changed) or the offer itself changed (reroll). */
async function waitOfferResolved(page, before) {
  await page.waitForFunction(
    (key) => {
      const s = window.__tinyReactor.run();
      return s.phase !== 'offer' || s.offer.join() + s.rerollsLeft + s.freeRerolls !== key;
    },
    before.offer.join() + before.rerollsLeft + before.freeRerolls,
    { timeout: 5000 },
  );
}

const center = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** Mouse drag of offer card `index` onto offer slot `slot`. `midShot` takes a screenshot mid-drag. */
async function dragCard(page, index, slot, midShot) {
  const from = await center(page.locator(`.offer [data-card="${index}"]`));
  const to = await center(page.locator(`.offer [data-drop-slot="${slot}"]`));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 15, from.y + 20, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 10 });
  if (midShot) {
    await page.waitForTimeout(150);
    check(await page.locator('.drag-ghost').isVisible(), 'drag ghost follows the pointer');
    check(await page.locator(`.offer [data-drop-slot="${slot}"].hover`).count() === 1, 'hovered drop slot is highlighted');
    await shot(page, midShot);
  }
  await page.mouse.up();
}

/**
 * Resolves one offer with the smart bot's decision through the UI. Upgrades are dragged with the
 * mouse (desktop) or tapped (touch); installs rotate between double-tap, keys and card+slot; replaces
 * use card + slot + confirming second tap.
 */
async function botOffer(page, ctx) {
  const s = await run(page);
  const d = await page.evaluate(() => {
    const h = window.__tinyReactor;
    return h.bots.smartBot.decide(h.run(), h.game.createRng(1));
  });
  const tap = (sel) => (ctx.touch ? page.tap(sel) : page.click(sel));
  if (d.kind === 'reroll') {
    await tap('[data-action=reroll]');
    await waitOfferResolved(page, s);
    return 'reroll';
  }
  if (d.kind === 'skip') {
    await tap('[data-action=skip]');
    await waitOfferResolved(page, s);
    return 'skip';
  }
  const placement = await page.evaluate(({ i, slot }) => {
    const h = window.__tinyReactor;
    const st = h.run();
    return h.game.placementFor(st.slots, st.offer[i], slot);
  }, { i: d.index, slot: d.slot });
  const card = `.offer [data-card="${d.index}"]`;
  const slotSel = `.offer [data-drop-slot="${d.slot}"]`;
  const before = s.slots[d.slot];

  if (placement === 'upgrade') {
    if (ctx.touch) {
      await tap(card);
      await page.waitForSelector(`${slotSel}[data-placement=upgrade]`);
      await tap(slotSel);
    } else {
      await dragCard(page, d.index, d.slot, ctx.dragShot ? ctx.dragShot : null);
      ctx.dragShot = null;
    }
    await waitOfferResolved(page, s);
    const after = (await run(page)).slots[d.slot];
    check(after.id === before.id && after.level > before.level, `${ctx.touch ? 'tap' : 'drag'} upgrades ${before.id} Lv ${before.level} → ${after.level}`);
    if (!ctx.leveledChecked) {
      ctx.leveledChecked = true;
      const fx = await page.waitForSelector('.slot-bar .slot.leveled .lvl-up-fx', { timeout: 1500 }).then(() => true, () => false);
      check(fx, 'level-up effect plays on the upgraded slot');
    }
    return 'upgrade';
  }

  if (placement === 'replace') {
    await tap(card);
    await page.waitForSelector(`${slotSel}[data-placement=replace]`);
    await tap(slotSel);
    await page.waitForSelector(`${slotSel}.confirming`);
    check((await run(page)).phase === 'offer', 'first tap on a different core only asks for confirmation');
    await tap(slotSel);
    await waitOfferResolved(page, s);
    const after = (await run(page)).slots[d.slot];
    check(after.id === s.offer[d.index] && after.id !== before.id, `confirmed replace: ${before.id} → ${after.id}`);
    return 'replace';
  }

  // install
  const firstEmpty = s.slots.indexOf(null);
  let mode = d.slot === firstEmpty ? ctx.installs++ % 3 : 2;
  if (mode === 1 && ctx.touch) mode = 2; // no keyboard on touch
  if (mode === 0) {
    await tap(card);
    await tap(card); // second tap on the selected card: first empty slot
  } else if (mode === 1) {
    await page.keyboard.press(String(d.index + 1));
    await page.keyboard.press(String(d.index + 1));
  } else {
    await tap(card);
    await page.waitForSelector(`${slotSel}[data-placement=install]`);
    await tap(slotSel);
  }
  await waitOfferResolved(page, s);
  const after = (await run(page)).slots[d.slot];
  check(after?.id === s.offer[d.index], `install ${after?.id} into slot ${d.slot} (${['double tap', 'keys', 'card + slot'][mode]})`);
  return 'install';
}

async function botPerk(page, ctx) {
  const s = await run(page);
  const i = await page.evaluate(() => {
    const h = window.__tinyReactor;
    return h.bots.smartBot.decidePerk(h.run(), h.game.createRng(1));
  });
  if (ctx.touch) await page.tap(`[data-perk-card="${i}"]`);
  else await page.keyboard.press(String(i + 1));
  await page.waitForFunction(() => window.__tinyReactor.run().phase !== 'perk', null, { timeout: 5000 });
  const after = await run(page);
  check(after.perks.length === s.perks.length + 1 && after.perks.at(-1) === s.perkOffer[i], `perk chosen: ${s.perkOffer[i]}`);
  return 'perk';
}

/** Plays with the bot through the UI until the phase is one of `until`. */
async function playUntil(page, until, ctx, hooks = {}) {
  const stats = { install: 0, upgrade: 0, replace: 0, skip: 0, reroll: 0, perk: 0 };
  ctx.installs ??= 0;
  for (;;) {
    const s = await waitPhase(page, ['offer', 'perk', ...until], 180_000);
    if (until.includes(s.phase)) return { s, stats };
    await dismissHints(page);
    await page.waitForTimeout(s.phase === 'offer' ? 650 : 700); // let the cards deal in
    if (hooks.before) await hooks.before(s, stats);
    const cur = await run(page);
    if (cur.phase === 'perk') stats[await botPerk(page, ctx)]++;
    else if (cur.phase === 'offer') stats[await botOffer(page, ctx)]++;
    if (hooks.after) await hooks.after(await run(page), stats);
  }
}

/** Builds a run in the page via the game API and stores it (then reload + Continue to play it). */
async function injectRun(page, spec) {
  await page.evaluate(
    ({ spec, RUN_KEY, SAVE_KEY }) => {
      const g = window.__tinyReactor.game;
      const sv = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null') ?? g.defaultSave();
      let s = g.startRun(g.runConfigFromUpgrades(sv.upgrades), spec.seed ?? 11);
      s.cycle = spec.stage;
      s.target = g.cycleTarget(spec.stage);
      s.slots = spec.slots;
      s.perks = spec.perks ?? [];
      for (let c = 1; c < spec.stage; c++) s.history.push({ cycle: c, target: g.cycleTarget(c), energy: g.cycleTarget(c) * 1.3, success: true });
      s.energy = s.target * (spec.energy ?? 0.3);
      s.tick = spec.tick ?? 6;
      if (spec.phase === 'offer') {
        s.phase = 'offer';
        s.offer = spec.offer;
        s.tick = 20;
        s.energy = s.target * 1.3;
        s.history.push({ cycle: spec.stage, target: s.target, energy: s.energy, success: true });
      }
      if (spec.phase === 'perk') {
        s.phase = 'perk';
        s.perkOffer = spec.perkOffer;
        s.tick = 20;
        s.energy = s.target * 1.3;
        s.history.push({ cycle: spec.stage, target: s.target, energy: s.energy, success: true });
      }
      localStorage.setItem(RUN_KEY, JSON.stringify(s));
    },
    { spec, RUN_KEY, SAVE_KEY },
  );
  await page.reload();
  await waitHook(page);
  await page.click('[data-action=play]');
  await page.waitForFunction(() => window.__tinyReactor.run?.());
}

const C = (id, level = 1) => ({ id, level });
const browser = await chromium.launch({ channel: 'chrome' });
const t0 = Date.now();

// ---------------------------------------------------------------- desktop
{
  const page = await newPage(browser, { width: 1440, height: 900 });
  await page.goto(`${URL}?seed=1001`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitHook(page);
  check((await page.textContent('.tagline')).toLowerCase().includes('town'), 'title tagline is about the town');
  check(await page.locator('.home .city svg').isVisible(), 'title screen shows the skyline');
  await shot(page, 'desktop-title');

  log('start run + tutorial');
  await page.click('[data-action=play]');
  let s = await waitPhase(page, ['running']);
  check(s.cycle === 1 && s.slots.length === 6, 'run starts at stage 1 with 6 slots');
  check((await page.textContent('[data-testid=cycle]')).replace(/\s+/g, ' ').includes('Stage 1 / 20'), 'HUD shows Stage 1 / 20');
  check((await page.textContent('.cycle-panel')).includes('Demand'), 'target is labelled Demand');
  check(await page.locator('.hint-reactor').isVisible(), 'first tutorial hint shown');
  check((await page.textContent('.hint-reactor')).toLowerCase().includes('demand'), 'hint talks about the demand');
  await page.click('[data-action=dismiss-hint]');
  check((await save(page)).hintsSeen.includes('reactor'), 'dismissed hint saved');
  check((await page.getAttribute('.game > .city', 'data-stage')) === '1', 'city is at stage 1');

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

  log('city lights follow energy');
  const lit0 = Number(await page.getAttribute('.game > .city', 'data-lit'));
  await page.click('[data-speed="3"]');
  await page.waitForFunction(() => window.__tinyReactor.run().secured, null, { timeout: 30_000 });
  await page.waitForTimeout(100);
  const lit1 = Number(await page.getAttribute('.game > .city', 'data-lit'));
  check(lit1 === 10 && lit1 > lit0, `windows light up as energy meets demand (${lit0} → ${lit1})`);

  log('speed 3x');
  const before = await run(page);
  await page.waitForTimeout(1000);
  const after = await run(page);
  const gained = after.phase === 'running' && after.cycle === before.cycle ? after.tick - before.tick : 99;
  check(gained >= 3, `3x runs ≥3 ticks per second (got ${gained})`);
  check((await page.getAttribute('[data-speed="3"]', 'aria-pressed')) === 'true', '3x button pressed');

  log('run 1: skip everything → blackout');
  s = await waitPhase(page, ['offer']);
  await page.waitForTimeout(700);
  check((await page.locator('.offer .card').count()) === 3, 'offer shows 3 cards');
  const offerText = await page.textContent('.offer');
  check(!/forecast|≈|projected/i.test(offerText), 'no forecasts or projections on the offer screen');
  check((await page.locator('.offer .card .cat-chip').count()) === 3, 'every card shows its category');
  check(await page.locator('.hint-modules').isVisible(), 'second tutorial hint on first offer');
  await dismissHints(page);
  await page.keyboard.press('s');
  s = await waitPhase(page, ['offer', 'over']);
  while (s.phase === 'offer') {
    await page.click('[data-action=skip]');
    s = await waitPhase(page, ['offer', 'over']);
  }
  check(s.outcome === 'defeat' && s.cycle === 3, `defeat at stage 3 when skipping (stage ${s.cycle})`);
  await page.waitForTimeout(1600);
  check((await page.textContent('.end-title')).includes('Blackout'), 'defeat screen says Blackout');
  check((await page.getAttribute('.game > .city', 'class')).includes('mood-dark') && (await page.getAttribute('.game > .city', 'data-lit')) === '0', 'city goes dark on defeat');
  await shot(page, 'desktop-defeat');
  check((await page.textContent('[data-testid=rp-earned]')).includes('+2 RP'), 'defeat screen shows +2 RP');
  check((await save(page)).rp === 2, 'RP recorded once (2)');

  log('instant restart (R)');
  await page.keyboard.press('r');
  s = await waitPhase(page, ['running']);
  check(s.cycle === 1 && s.tick <= 2 && s.history.length === 0, 'R restarts a fresh run immediately');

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
  check((await page.textContent('.stat-tiles')).includes('Highest stage'), 'stats use "stage"');
  await page.reload();
  await waitHook(page);
  check((await save(page)).stats.totalRuns === 2 && (await save(page)).rp === 2, 'save persists across reload');

  log('research in groups');
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.rp = 200; // debug grant for the e2e
    localStorage.setItem(key, JSON.stringify(s));
  }, SAVE_KEY);
  await page.reload();
  await waitHook(page);
  await page.click('[data-action=research]');
  check((await page.textContent('[data-testid=rp-balance]')).includes('200'), 'RP balance shown');
  const groups = await page.$$eval('.research-group', (els) => els.map((e) => e.dataset.group));
  check(JSON.stringify(groups) === JSON.stringify(['reactor', 'perks', 'cores', 'categories']), `research grouped: ${groups.join(', ')}`);
  check((await page.textContent('[data-upgrade=perkLibrary]')).includes('Overpressure'), 'Perk Library lists the perks it adds');
  check((await page.textContent('[data-upgrade=unlockThorium]')).includes('Locked'), 'core unlock shows Locked');
  const buy = async (id, times = 1) => {
    for (let i = 0; i < times; i++) await page.click(`[data-upgrade=${id}] button`);
  };
  await buy('ignition', 3); // 35
  await buy('reroll'); // 6
  await buy('luck'); // 6
  await buy('precharge', 2); // 12
  await buy('seventhSlot'); // 60
  await buy('perkLibrary'); // 15
  await buy('perkChoice'); // 30
  await buy('unlockThorium'); // 12
  await buy('masteryFission'); // 12
  check((await page.textContent('[data-testid=level-ignition]')).trim() === '3/3', 'ignition maxed');
  check((await page.textContent('[data-testid=level-unlockThorium]')).trim() === 'Unlocked', 'Thorium Reserve unlocked');
  check((await page.textContent('[data-testid=level-masteryFission]')).trim() === '1/2', 'Fission Mastery 1/2');
  check((await page.textContent('[data-testid=level-perkChoice]')).trim() === '1/1', 'Perk Scout bought');
  check((await save(page)).rp === 12, `RP after purchases = 12 (${(await save(page)).rp})`);
  check(await page.locator('[data-upgrade=seventhSlot] button').isDisabled(), 'maxed research is disabled');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(5, 5);
  await shot(page, 'desktop-research');
  await page.reload();
  await waitHook(page);
  const sv = await save(page);
  check(sv.upgrades.unlockThorium === 1 && sv.upgrades.perkLibrary === 1 && sv.rp === 12, 'research persists across reload');

  log('how to play shows locks');
  await page.click('[data-action=help]');
  check((await page.locator('.gloss-item[data-core=thorium].locked').count()) === 0, 'unlocked Thorium is not shown as locked');
  check((await page.locator('.gloss-item[data-core=cavity].locked').count()) === 1, 'Resonant Cavity shown as locked');
  check((await page.locator('.gloss-item[data-perk=crossLinking].locked').count()) === 1, 'Library-2 perk shown as locked');
  check((await page.locator('.gloss-item[data-perk=overpressure].locked').count()) === 0, 'Library-1 perk unlocked');
  const helpText = await page.textContent('.screen');
  check(!/forecast|≈|for example|e\.g\./i.test(helpText), 'how-to has no worked examples');
  await page.click('[data-action=back]');

  log('full 20-stage run at 3x through the UI (smart bot decides)');
  await page.click('[data-action=play]');
  s = await waitPhase(page, ['running']);
  check(s.slots.length === 7 && s.rerollsLeft === 1 && s.config.perkChoices === 4, 'research applied: 7 slots, 1 reroll, 4 perk choices');
  check((await page.locator('.slot-bar .slot').count()) === 7, '7 slots rendered');
  await page.click('[data-speed="3"]');
  const ctx = { touch: false, dragShot: 'desktop-drag' };
  const shotsTaken = new Set();
  let reloaded = false;
  let confirmCancelled = false;
  let setPanelChecked = false;
  const res = await playUntil(page, ['victory', 'over'], ctx, {
    async before(st) {
      if (st.phase === 'perk' && !shotsTaken.has('perk')) {
        shotsTaken.add('perk');
        check(st.cycle === 4, `first perk pick after stage 4 (stage ${st.cycle})`);
        check((await page.locator('.perk-card').count()) === 4, '4 perk choices with Perk Scout');
        await page.waitForTimeout(500);
        await shot(page, 'desktop-perk');
      }
      if (st.phase !== 'offer') return;
      if (st.cycle === 3 && !shotsTaken.has('offer')) {
        shotsTaken.add('offer');
        // Select a card that matches an installed core to show the placement highlights.
        const idx = Math.max(0, st.offer.findIndex((id) => st.slots.some((m) => m?.id === id)));
        await page.click(`.offer [data-card="${idx}"]`);
        await page.waitForSelector('.offer .slots.has-targets');
        const pls = await page.$$eval('.offer [data-placement]', (els) => els.map((e) => e.dataset.placement));
        check(pls.length === 7 && pls.every((p) => ['install', 'upgrade', 'replace', 'maxed'].includes(p)), `every slot shows a placement (${[...new Set(pls)].join('/')})`);
        await shot(page, 'desktop-offer');
        await page.keyboard.press('Escape');
        await page.waitForSelector('.offer .slots:not(.has-targets)');
      }
      if (!confirmCancelled && st.slots.filter(Boolean).length >= 2) {
        // Replace needs a confirm: one tap on a different core, then Esc, leaves everything unchanged.
        const idx = st.offer.findIndex((id) => st.slots.some((m) => m && m.id !== id));
        const slot = st.slots.findIndex((m) => m && m.id !== st.offer[idx]);
        if (idx >= 0 && slot >= 0) {
          confirmCancelled = true;
          await page.click(`.offer [data-card="${idx}"]`);
          await page.click(`.offer [data-drop-slot="${slot}"]`);
          await page.waitForSelector(`.offer [data-drop-slot="${slot}"].confirming`);
          check((await page.textContent('.offer-help')).includes('confirm'), 'replace asks to confirm');
          await page.keyboard.press('Escape');
          await page.keyboard.press('Escape');
          const now = await run(page);
          check(now.phase === 'offer' && JSON.stringify(now.slots) === JSON.stringify(st.slots), 'cancelled replace changes nothing');
        }
      }
      if (st.cycle === 6 && !reloaded) {
        reloaded = true;
        await page.reload();
        await waitHook(page);
        check((await page.textContent('[data-action=play]')).includes('Continue run'), 'title offers Continue run after reload');
        await page.click('[data-action=play]');
        const back = await waitPhase(page, ['offer']);
        check(back.cycle === st.cycle && back.offer.join() === st.offer.join() && JSON.stringify(back.slots) === JSON.stringify(st.slots), 'offer survives a reload');
        await page.waitForTimeout(700);
      }
    },
    async after(st) {
      if (!setPanelChecked && st.phase === 'running') {
        const status = await page.evaluate(() => {
          const h = window.__tinyReactor;
          const r = h.run();
          return h.game.setBonusStatus(r.slots, r.perks, r.config.mastery).filter((x) => x.activeTier >= 0).map((x) => x.category);
        });
        if (status.length) {
          setPanelChecked = true;
          const shown = await page.$$eval('.build-panel .set-row.active [data-set]', (els) => els.map((e) => e.dataset.set));
          check(status.every((c) => shown.includes(c)), `set-bonus panel shows active sets (${shown.join(', ')})`);
        }
      }
      if (st.phase === 'running' && st.cycle === 2 && !shotsTaken.has('early')) {
        shotsTaken.add('early');
        await page.waitForTimeout(1200);
        await dismissHints(page);
        await shot(page, 'desktop-early');
      }
      if (st.phase === 'running' && st.cycle >= 18 && !shotsTaken.has('late')) {
        shotsTaken.add('late');
        await page.waitForFunction(() => {
          const r = window.__tinyReactor.run();
          return r.phase !== 'running' || r.tick >= 9;
        });
        await page.mouse.move(5, 5);
        await shot(page, 'desktop-late');
        check(Number(await page.getAttribute('.game > .city', 'data-stage')) === st.cycle, 'city grows with the stage');
        check((await page.locator('.perk-list .perk-chip').count()) === st.perks.length, 'acquired perks shown during play');
      }
    },
  });
  s = res.s;
  log('bot actions', JSON.stringify(res.stats));
  check(res.stats.perk >= 4, `perk picks at stages 4/8/12/16 (${res.stats.perk})`);
  check(res.stats.upgrade >= 1, 'drag-to-upgrade exercised');
  check(res.stats.install >= 3, 'installs exercised');
  check(confirmCancelled && setPanelChecked, 'replace confirm and set panel exercised');
  check(s.phase === 'victory', `victory reached (phase ${s.phase}, stage ${s.cycle})`);
  if (s.phase === 'victory') {
    await page.waitForTimeout(1500);
    check((await page.getAttribute('.game > .city', 'class')).includes('mood-victory'), 'city fully lit on victory');
    await shot(page, 'desktop-victory');
    log('endless');
    const rpBefore = (await save(page)).rp;
    await page.click('[data-action=endless]');
    const e = await playUntil(page, ['over'], ctx, {
      async after(st) {
        if (st.phase === 'running' && st.cycle >= 24) {
          await page.click('[data-action=abandon]');
          await page.click('[data-action=confirm-abandon]');
        }
      },
    });
    check(e.stats.perk >= 1, 'endless starts with a perk pick after stage 20');
    check(e.s.outcome === 'victory' && e.s.cycle > 20, `endless ends as victory (stage ${e.s.cycle})`);
    const cleared = e.s.history.filter((h) => h.success && h.cycle > 20).length;
    const rpAfter = (await save(page)).rp;
    check(rpAfter - rpBefore === 20 + 10 + cleared, `RP for 20 stages + victory + endless (${rpAfter - rpBefore})`);
    const st = (await save(page)).stats;
    check(st.victories === 1 && st.highestCycle === e.s.cycle && st.highestTick > 0, 'stats updated after victory');
  }
  await page.context().close();
}

// ---------------------------------------------------------------- mobile (touch)
{
  const page = await newPage(browser, { width: 390, height: 844 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await page.goto(`${URL}?seed=2024`);
  await page.evaluate((key) => {
    localStorage.clear();
    // A v1 save: migrated on load.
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
  const mig = await save(page);
  check(mig.version === 2 && mig.rp === 9 && mig.upgrades.ignition === 3, 'v1 save migrated (RP and research kept)');
  await page.tap('[data-action=research]');
  await shot(page, 'mobile-research');
  await page.tap('[data-action=back]');

  log('mobile: tap-to-upgrade');
  await injectRun(page, {
    stage: 5,
    phase: 'offer',
    slots: [C('generator', 2), C('controlRods'), C('battery'), null, null, null],
    offer: ['generator', 'overclock', 'superconductor'],
  });
  await page.waitForTimeout(700);
  await page.tap('.offer [data-card="0"]');
  await page.waitForSelector('.offer [data-drop-slot="0"][data-placement=upgrade]');
  const pls = await page.$$eval('.offer [data-placement]', (els) => els.map((e) => e.dataset.placement));
  check(pls.join() === 'upgrade,replace,replace,install,install,install', `placements for a duplicate card (${pls.join()})`);
  await shot(page, 'mobile-offer');
  await page.tap('.offer [data-drop-slot="0"]');
  let s = await waitPhase(page, ['running']);
  check(s.slots[0].id === 'generator' && s.slots[0].level === 3 && s.cycle === 6, 'tap on the matching core upgrades it to Lv 3');
  check(await page.waitForSelector('.slot-bar .slot.leveled', { timeout: 1500 }).then(() => true, () => false), 'level-up effect on mobile');
  check((await page.locator('.slot-bar [data-slot="0"] .lvl-pips span.on').count()) === 2, 'slot shows 2 upgrade pips');

  log('mobile: replace needs a confirming second tap');
  await injectRun(page, {
    stage: 9,
    phase: 'offer',
    slots: [C('generator', 6), C('controlRods', 2), C('battery'), C('resonator'), C('coil'), C('lens')],
    offer: ['generator', 'overclock', 'superconductor'],
  });
  await page.waitForTimeout(700);
  await page.tap('.offer [data-card="0"]');
  await page.waitForSelector('.offer [data-drop-slot="0"][data-placement=maxed]');
  check(await page.locator('.offer [data-drop-slot="0"]').isDisabled(), 'max-level core is not a drop target');
  await page.tap('.offer [data-card="1"]');
  await page.tap('.offer [data-drop-slot="4"]');
  await page.waitForSelector('.offer [data-drop-slot="4"].confirming');
  check((await run(page)).phase === 'offer', 'first tap does not replace');
  await shot(page, 'mobile-replace');
  await page.tap('.offer [data-drop-slot="4"]');
  s = await waitPhase(page, ['running']);
  check(s.slots[4].id === 'overclock' && s.slots[4].level === 1, 'second tap replaces Uncertainty Coil with Turbine');
  await page.tap('.slot-bar [data-slot="4"]');
  await page.waitForSelector('.tip');
  check((await page.textContent('.tip')).includes('Lv 1/6'), 'tap opens a core tooltip with its level');
  await page.waitForTimeout(400);
  await shot(page, 'mobile-tooltip');
  await page.tap('.energy');

  log('mobile: late-stage city');
  await injectRun(page, {
    stage: 17,
    tick: 9,
    energy: 0.55,
    slots: [C('generator', 5), C('superconductor', 3), C('overclock', 3), C('controlRods', 4), C('singularity', 2), C('capacitor', 2)],
    perks: ['refinedFuel', 'hotSpots', 'harmonics', 'momentum'],
  });
  await page.waitForTimeout(1200);
  await shot(page, 'mobile-late');

  log('mobile: perk screen');
  await injectRun(page, { stage: 8, phase: 'perk', slots: [C('generator', 3), C('overclock'), null, null, null, null], perks: ['refinedFuel'], perkOffer: ['hotSpots', 'harmonics', 'momentum'] });
  await page.waitForTimeout(900);
  await shot(page, 'mobile-perk');
  await page.tap('[data-perk-card="1"]');
  s = await waitPhase(page, ['running']);
  check(s.perks.join() === 'refinedFuel,harmonics' && s.cycle === 9, 'tap picks a perk and starts the next stage');

  log('mobile: natural run with taps through stage 5');
  await page.click('[data-action=abandon]');
  await page.click('[data-action=confirm-abandon]');
  await waitPhase(page, ['over']);
  await page.tap('[data-action=restart]');
  await waitPhase(page, ['running']);
  await page.tap('[data-speed="3"]');
  await page.waitForTimeout(1500);
  await shot(page, 'mobile-early');
  const mctx = { touch: true };
  const r = await playUntil(page, ['over', 'victory'], mctx, {
    async after(st) {
      if (st.phase === 'running' && st.cycle >= 6) {
        await page.tap('[data-action=abandon]');
        await page.tap('[data-action=confirm-abandon]');
      }
    },
  });
  log('mobile bot actions', JSON.stringify(r.stats));
  check(r.stats.perk === 1 && r.s.perks.length === 1, 'perk picked by tap after stage 4');
  check(r.s.phase === 'over' && r.s.cycle === 6, `mobile run abandoned at stage 6 (${r.s.phase} ${r.s.cycle})`);
  await page.waitForTimeout(1600);
  await shot(page, 'mobile-defeat');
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
